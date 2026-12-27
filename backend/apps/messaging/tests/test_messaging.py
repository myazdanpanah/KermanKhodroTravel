import uuid
from datetime import timedelta
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework import status
from apps.accounts.models import Company, Division
from apps.messaging.models import (
    Attachment,
    Conversation,
    ConversationMembership,
    Channel,
    Message,
    Reaction,
    Announcement,
    AnnouncementAcknowledgment,
)
from apps.messaging.services.conversation_service import (
    get_or_create_direct_conversation,
    create_group_conversation,
    sync_department_conversation,
)
from apps.messaging.services.message_service import (
    send_message,
    edit_message,
    delete_message,
    add_reaction,
    remove_reaction,
    advance_read_cursor,
)

User = get_user_model()


class MessagingCoreTests(TestCase):
    def setUp(self):
        self.company_a = Company.objects.create(name="Company A")
        self.company_b = Company.objects.create(name="Company B")

        self.user_a1 = User.objects.create_user(
            username="user_a1",
            password="password123",
            company=self.company_a,
            first_name="Ali",
            last_name="Rezaei",
        )
        self.user_a2 = User.objects.create_user(
            username="user_a2",
            password="password123",
            company=self.company_a,
            first_name="Sara",
            last_name="Ahmadi",
        )
        self.user_b1 = User.objects.create_user(
            username="user_b1",
            password="password123",
            company=self.company_b,
            first_name="Hassan",
            last_name="Moradi",
        )

        self.client_a1 = APIClient()
        self.client_a1.force_authenticate(user=self.user_a1)

        self.client_a2 = APIClient()
        self.client_a2.force_authenticate(user=self.user_a2)

        self.client_b1 = APIClient()
        self.client_b1.force_authenticate(user=self.user_b1)

    def test_direct_conversation_canonical_and_idempotent(self):
        """Ensure exactly one canonical 1-to-1 conversation exists between two users in the same company."""
        conv1, created1 = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)
        self.assertTrue(created1)

        # Call in reverse order
        conv2, created2 = get_or_create_direct_conversation(self.company_a.id, self.user_a2, self.user_a1)
        self.assertFalse(created2)
        self.assertEqual(conv1.id, conv2.id)

        # Memberships
        self.assertEqual(conv1.memberships.count(), 2)

    def test_cannot_create_direct_with_cross_tenant_user(self):
        """Cross-tenant direct conversation must be blocked."""
        with self.assertRaises(PermissionError):
            get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_b1)

    def test_message_send_and_sequence(self):
        """Sending messages assigns monotonic sequence and updates conversation preview."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)

        msg1 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Hello Sara",
        )
        self.assertEqual(msg1.sequence, 1)

        msg2 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a2,
            conversation_id=conv.id,
            content="Hello Ali",
        )
        self.assertEqual(msg2.sequence, 2)

        conv.refresh_from_db()
        self.assertEqual(conv.last_message_preview, "Hello Ali")

    def test_message_idempotency_with_client_message_id(self):
        """Duplicate submissions with same client_message_id must return existing message."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)
        client_msg_id = uuid.uuid4()

        msg1 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Payment confirmation",
            client_message_id=client_msg_id,
        )

        msg2 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Payment confirmation",
            client_message_id=client_msg_id,
        )

        self.assertEqual(msg1.id, msg2.id)
        self.assertEqual(Message.objects.filter(conversation=conv).count(), 1)

    def test_message_edit_and_tombstone_delete(self):
        """Sender can edit message; delete leaves tombstone record."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)
        msg = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Initial message",
        )

        edited = edit_message(self.user_a1, msg.id, "Corrected message")
        self.assertEqual(edited.content, "Corrected message")
        self.assertIsNotNone(edited.edited_at)
        self.assertEqual(edited.revisions.count(), 1)

        deleted = delete_message(self.user_a1, msg.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.content, "این پیام حذف شده است.")

    def test_message_is_locked_for_edit_and_delete_after_fifteen_minutes(self):
        """After 15 minutes neither edit nor delete is allowed for the sender."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)
        msg = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Locked message",
        )
        Message.objects.filter(pk=msg.pk).update(
            created_at=timezone.now() - timedelta(minutes=16)
        )
        msg.refresh_from_db()

        with self.assertRaisesMessage(ValueError, "cannot be edited"):
            edit_message(self.user_a1, msg.id, "Changed")
        with self.assertRaisesMessage(ValueError, "cannot be deleted"):
            delete_message(self.user_a1, msg.id)
        msg.refresh_from_db()
        self.assertEqual(msg.content, "Locked message")
        self.assertIsNone(msg.deleted_at)

        edit_response = self.client_a1.patch(
            f"/api/v1/messaging/messages/{msg.id}/",
            {"content": "Changed"},
            format="json",
        )
        self.assertEqual(edit_response.status_code, status.HTTP_400_BAD_REQUEST)
        delete_response = self.client_a1.delete(f"/api/v1/messaging/messages/{msg.id}/")
        self.assertEqual(delete_response.status_code, status.HTTP_400_BAD_REQUEST)

        listed = self.client_a1.get(f"/api/v1/messaging/conversations/{conv.id}/messages/")
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertTrue(listed.data[0]["is_locked"])

    def test_group_creation_and_membership_management(self):
        """Creator is owner; members can be added and removed."""
        group = create_group_conversation(
            company_id=self.company_a.id,
            creator=self.user_a1,
            title="Finance Team",
            member_ids=[self.user_a2.id],
        )

        owner_m = group.memberships.get(user=self.user_a1)
        self.assertEqual(owner_m.role, "OWNER")

        member_m = group.memberships.get(user=self.user_a2)
        self.assertEqual(member_m.role, "MEMBER")

        # Has default general channel
        self.assertTrue(group.channels.filter(slug="general").exists())

    def test_department_auto_synchronization(self):
        """Department group auto-syncs active division members."""
        div = Division.objects.create(name="Engineering", company=self.company_a, manager=self.user_a1)
        self.user_a1.division = div
        self.user_a1.save()
        self.user_a2.division = div
        self.user_a2.save()

        conv = sync_department_conversation(div.id)
        self.assertEqual(conv.memberships.filter(state="ACTIVE").count(), 2)

        # Remove user_a2 from division and sync again
        self.user_a2.division = None
        self.user_a2.save()

        conv_synced = sync_department_conversation(div.id)
        self.assertEqual(conv_synced.memberships.filter(state="ACTIVE").count(), 1)
        self.assertEqual(conv_synced.memberships.get(user=self.user_a2).state, "LEFT")

    def test_rest_api_conversation_flow(self):
        """Verify REST endpoints for list, direct create, messages, and read receipts."""
        # 1. Create direct conversation via REST
        res = self.client_a1.post("/api/v1/messaging/conversations/direct/", {"user_id": self.user_a2.id})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        conv_id = res.data["id"]

        # 2. Send message via REST
        res_msg = self.client_a1.post(
            f"/api/v1/messaging/conversations/{conv_id}/messages/",
            {"content": "REST API message test"},
        )
        self.assertEqual(res_msg.status_code, status.HTTP_201_CREATED)
        msg_id = res_msg.data["id"]

        # 3. Recipient views message timeline
        res_list = self.client_a2.get(f"/api/v1/messaging/conversations/{conv_id}/messages/")
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_list.data), 1)

        # 4. Add reaction
        res_react = self.client_a2.post(f"/api/v1/messaging/messages/{msg_id}/reactions/", {"emoji": "👍"})
        self.assertEqual(res_react.status_code, status.HTTP_201_CREATED)

    def test_tenant_isolation_in_rest_api(self):
        """User B1 in Company B cannot access Company A's conversation or messages."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)

        # User B1 tries to read conversation
        res = self.client_b1.get(f"/api/v1/messaging/conversations/{conv.id}/")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

        # User B1 tries to read messages
        res_msg = self.client_b1.get(f"/api/v1/messaging/conversations/{conv.id}/messages/")
        self.assertEqual(res_msg.status_code, status.HTTP_404_NOT_FOUND)

    def test_conversation_detail_stats_counts_messages_and_files(self):
        """Conversation detail reports message count and sent files by category."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)

        msg1 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Message with files",
        )
        msg2 = send_message(
            company_id=self.company_a.id,
            sender=self.user_a2,
            conversation_id=conv.id,
            content="Message with more files",
        )
        deleted_msg = send_message(
            company_id=self.company_a.id,
            sender=self.user_a1,
            conversation_id=conv.id,
            content="Deleted message",
        )
        delete_message(self.user_a1, deleted_msg.id)

        def add_attachment(message, mime_type, filename, **extra):
            return Attachment.objects.create(
                company=self.company_a,
                conversation=conv,
                message=message,
                uploaded_by=self.user_a1,
                file=f"uploads/qa/{filename}",
                original_filename=filename,
                mime_type=mime_type,
                file_size=100,
                status=extra.pop("status", "AVAILABLE"),
                **extra,
            )

        # Counted sent files: 2 images, 3 documents, 1 video, 2 audio.
        add_attachment(msg1, "image/png", "photo.png")
        add_attachment(msg1, "application/pdf", "letter.pdf")
        add_attachment(msg1, "video/mp4", "clip.mp4")
        add_attachment(msg1, "audio/webm", "voice-1.webm")
        add_attachment(msg2, "image/jpeg", "photo.jpg")
        add_attachment(msg2, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "doc.docx")
        add_attachment(msg2, "audio/wav", "voice-2.wav")
        add_attachment(msg2, "application/octet-stream", "archive.bin")

        # Excluded: rejected, soft-deleted, attached to deleted message, unsent.
        add_attachment(msg1, "image/png", "rejected.png", status="REJECTED")
        add_attachment(msg2, "application/pdf", "deleted.pdf", deleted_at=timezone.now())
        add_attachment(deleted_msg, "video/mp4", "deleted-msg.mp4")
        add_attachment(None, "audio/mpeg", "unsent.mp3")

        res = self.client_a1.get(f"/api/v1/messaging/conversations/{conv.id}/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res.data["stats"],
            {
                "message_count": 2,
                "image_count": 2,
                "document_count": 3,
                "video_count": 1,
                "audio_count": 2,
                "files_count": 8,
            },
        )

    def test_voice_message_longer_than_five_minutes_is_rejected(self):
        """Voice metadata over 300 seconds is rejected and leaves no message."""
        conv, _ = get_or_create_direct_conversation(self.company_a.id, self.user_a1, self.user_a2)
        url = f"/api/v1/messaging/conversations/{conv.id}/messages/"

        ok = self.client_a1.post(
            url,
            {"content": "", "metadata": {"voice": True, "duration_seconds": 300}},
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)

        too_long = self.client_a1.post(
            url,
            {"content": "", "metadata": {"voice": True, "duration_seconds": 301}},
            format="json",
        )
        self.assertEqual(too_long.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("metadata", too_long.data)
        self.assertEqual(Message.objects.filter(conversation=conv, deleted_at__isnull=True).count(), 1)
