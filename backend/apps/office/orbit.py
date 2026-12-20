"""Office → Orbit (internal messenger) bridge.

One shared helper for direct messages sent by office events: letter referral,
reply, board reminders and (later) meeting invitations. A broken messenger
must never break the office action that triggered the message.
"""

from __future__ import annotations


def send_orbit_message(actor, user, text: str) -> bool:
    """Send a direct Orbit message from actor to user. Returns True when sent."""
    if actor is None or user is None or actor.id == user.id:
        return False
    if getattr(actor, "company_id", None) != getattr(user, "company_id", None):
        return False
    message = (text or "").strip()
    if not message:
        return False
    try:
        from apps.messaging.services.conversation_service import get_or_create_direct_conversation
        from apps.messaging.services.message_service import send_message

        conversation, _created = get_or_create_direct_conversation(actor.company_id, actor, user)
        send_message(actor.company_id, actor, conversation.id, message)
        return True
    except Exception:  # noqa: BLE001 — a messenger failure must not stop office work
        return False
