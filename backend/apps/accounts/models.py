from django.db import models


class FailedLogin(models.Model):
    """Stored in the database so lockout works even when Redis is down (RL-3)."""

    username = models.CharField(max_length=150, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    def __str__(self):
        return f"{self.username} at {self.created_at:%Y-%m-%d %H:%M}"
