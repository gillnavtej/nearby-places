import math
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import exceptions, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.core.exceptions import AccountLocked, DomainError
from apps.core.permissions import IsStaff
from apps.core.throttles import AdminThrottle, LoginThrottle, PasswordResetThrottle, RefreshThrottle

from .models import FailedLogin


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=256, trim_whitespace=False)


def lockout_remaining(username):
    window = timezone.now() - timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
    attempts = FailedLogin.objects.filter(username__iexact=username, created_at__gte=window).order_by("created_at")
    if attempts.count() < settings.LOGIN_LOCKOUT_ATTEMPTS:
        return 0
    oldest_relevant = list(attempts)[-settings.LOGIN_LOCKOUT_ATTEMPTS]
    unlock_at = oldest_relevant.created_at + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
    return max(0, math.ceil((unlock_at - timezone.now()).total_seconds()))


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def user_payload(user):
    return {
        "id": user.pk,
        "username": user.username,
        "email": user.email,
        "is_staff": user.is_staff,
        "last_login": user.last_login.isoformat() if user.last_login else None,
    }


def sign_out_everywhere(user):
    """Blacklist every refresh token the user holds: all other sessions end at their next refresh."""
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


def validate_new_password(user, new, confirm):
    if new != confirm:
        raise serializers.ValidationError({"new_password_confirm": ["The two passwords don't match."]})
    try:
        password_validation.validate_password(new, user)
    except Exception as exc:  # django.core.exceptions.ValidationError
        messages = getattr(exc, "messages", [str(exc)])
        raise serializers.ValidationError({"new_password": messages}) from exc


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        ser = LoginSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        username = ser.validated_data["username"].strip()
        wait = lockout_remaining(username)
        if wait:
            minutes = math.ceil(wait / 60)
            raise AccountLocked(
                f"Too many attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
                details={"retry_after": wait},
            )
        user = authenticate(request, username=username, password=ser.validated_data["password"])
        if user is None or not user.is_staff:
            FailedLogin.objects.create(username=username)
            raise DomainError("Invalid username or password.", code="invalid_credentials", status_code=401)
        FailedLogin.objects.filter(username__iexact=username).delete()
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        return Response({**tokens_for(user), "user": user_payload(user)})


class RefreshView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [RefreshThrottle]

    def post(self, request):
        ser = TokenRefreshSerializer(data=request.data)
        try:
            ser.is_valid(raise_exception=True)
        except (TokenError, InvalidToken) as exc:
            raise DomainError(
                "Session expired, please sign in again.", code="session_expired", status_code=401
            ) from exc
        except serializers.ValidationError as exc:
            raise DomainError(
                "Session expired, please sign in again.", code="session_expired", status_code=401
            ) from exc
        except exceptions.AuthenticationFailed as exc:
            raise DomainError("Your access was removed.", code="access_removed", status_code=401) from exc
        data = dict(ser.validated_data)
        # AUTH-7: a deactivated or demoted admin cannot keep refreshing.
        user_id = (
            RefreshToken(data.get("refresh", request.data.get("refresh")))["user_id"] if data.get("refresh") else None
        )
        if user_id is not None:
            user = get_user_model().objects.filter(pk=user_id).first()
            if not user or not user.is_active or not user.is_staff:
                raise DomainError("Your access was removed.", code="access_removed", status_code=401)
        return Response(data)


class LogoutView(APIView):
    permission_classes = [IsStaff]

    def post(self, request):
        token = request.data.get("refresh")
        if token:
            try:
                RefreshToken(token).blacklist()
            except TokenError:
                pass
        return Response(status=204)


class MeView(APIView):
    permission_classes = [IsStaff]

    def get(self, request):
        return Response(user_payload(request.user))


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password_confirm = serializers.CharField(max_length=256, trim_whitespace=False)


class ChangePasswordView(APIView):
    """Signed-in admin changes their password; every other session is signed out."""

    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def post(self, request):
        ser = ChangePasswordSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(ser.validated_data["current_password"]):
            raise serializers.ValidationError({"current_password": ["Your current password is incorrect."]})
        new = ser.validated_data["new_password"]
        if user.check_password(new):
            raise serializers.ValidationError({"new_password": ["Choose a password different from the current one."]})
        validate_new_password(user, new, ser.validated_data["new_password_confirm"])
        user.set_password(new)
        user.save(update_fields=["password"])
        sign_out_everywhere(user)
        # This session continues with a fresh pair of tokens.
        return Response({**tokens_for(user), "user": user_payload(user)})


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetRequestView(APIView):
    """Emails a one-hour reset link. Always answers the same way, so it can't reveal which emails exist."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        ser = PasswordResetRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        email = ser.validated_data["email"].strip()
        for user in get_user_model().objects.filter(email__iexact=email, is_active=True, is_staff=True):
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            link = f"{settings.FRONTEND_URL}/admin/reset-password?uid={uid}&token={token}"
            send_mail(
                subject="Reset your Nearby Services admin password",
                message=(
                    f"Hi {user.username},\n\nUse this link to choose a new password. It works once, "
                    f"for {settings.PASSWORD_RESET_TIMEOUT // 60} minutes:\n\n{link}\n\n"
                    "If you didn't ask for this, you can ignore this email; your password stays the same."
                ),
                from_email=None,
                recipient_list=[user.email],
                fail_silently=True,
            )
        return Response(
            {"message": "If an admin account uses that email, a reset link is on its way. It works for 1 hour."}
        )


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password_confirm = serializers.CharField(max_length=256, trim_whitespace=False)


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        ser = PasswordResetConfirmSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        invalid = DomainError(
            "This reset link is invalid or has expired. Ask for a new one.", code="reset_link_invalid", status_code=400
        )
        try:
            pk = force_str(urlsafe_base64_decode(ser.validated_data["uid"]))
            user = get_user_model().objects.get(pk=pk, is_active=True, is_staff=True)
        except (ValueError, TypeError, OverflowError, get_user_model().DoesNotExist) as exc:
            raise invalid from exc
        if not default_token_generator.check_token(user, ser.validated_data["token"]):
            raise invalid
        validate_new_password(user, ser.validated_data["new_password"], ser.validated_data["new_password_confirm"])
        user.set_password(ser.validated_data["new_password"])  # also makes the link unusable again
        user.save(update_fields=["password"])
        sign_out_everywhere(user)
        FailedLogin.objects.filter(username__iexact=user.username).delete()  # a reset also lifts a lockout
        return Response({"message": "Password changed. You can sign in with the new password."})
