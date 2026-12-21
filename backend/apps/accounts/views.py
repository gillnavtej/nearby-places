import math
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.utils import timezone
from rest_framework import exceptions, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from apps.core.exceptions import AccountLocked, DomainError
from apps.core.permissions import IsStaff
from apps.core.throttles import LoginThrottle, RefreshThrottle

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
    return {"id": user.pk, "username": user.username, "is_staff": user.is_staff}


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
