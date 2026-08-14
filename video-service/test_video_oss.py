import os
import tempfile
import unittest
from unittest.mock import Mock, patch

import app


class VideoOssPersistenceTest(unittest.TestCase):
    def test_upload_video_to_oss_returns_gateway_url(self):
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as video_file:
            video_file.write(b"mp4-bytes")
            filepath = video_file.name

        response = Mock()
        response.raise_for_status = Mock()
        response.json.return_value = {
            "success": True,
            "url": "https://cdn.example/videos/result.mp4",
            "key": "videos/result.mp4",
            "size": 9,
        }

        try:
            with patch("app.requests.post", return_value=response) as post:
                result = app.upload_video_to_oss(
                    filepath,
                    "result.mp4",
                    headers={
                        "Authorization": "Bearer test-token",
                        "Cookie": "session=test",
                        "x-session-id": "sid-test",
                        "X-Ignore": "not-forwarded",
                    },
                )

            self.assertEqual(result["url"], "https://cdn.example/videos/result.mp4")
            post.assert_called_once()
            self.assertEqual(post.call_args.kwargs["timeout"], app.VIDEO_OSS_UPLOAD_TIMEOUT)
            self.assertEqual(
                post.call_args.kwargs["headers"],
                {
                    "Authorization": "Bearer test-token",
                    "Cookie": "session=test",
                    "x-session-id": "sid-test",
                },
            )
        finally:
            if os.path.exists(filepath):
                os.remove(filepath)

    def test_upload_video_to_oss_preserves_gateway_error_message(self):
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as video_file:
            video_file.write(b"mp4-bytes")
            filepath = video_file.name

        response = Mock()
        response.raise_for_status.side_effect = app.requests.HTTPError(
            "400 Client Error",
            response=response,
        )
        response.json.return_value = {
            "success": False,
            "error": "仅支持图片上传，当前类型为: video/mp4",
        }

        try:
            with patch("app.requests.post", return_value=response):
                with self.assertRaisesRegex(
                    app.requests.HTTPError,
                    "仅支持图片上传",
                ):
                    app.upload_video_to_oss(filepath, "result.mp4")
        finally:
            if os.path.exists(filepath):
                os.remove(filepath)

    def test_persist_generated_videos_preserves_order_and_removes_local_files(self):
        videos = [
            {"video_name": "first.mp4", "sequence": ["first.jpg"]},
            {"video_name": "second.mp4", "sequence": ["second.jpg"]},
        ]

        with tempfile.TemporaryDirectory() as output_dir:
            for video in videos:
                with open(os.path.join(output_dir, video["video_name"]), "wb") as file:
                    file.write(b"mp4")

            with patch(
                "app.upload_video_to_oss",
                side_effect=[
                    {"url": "https://cdn.example/videos/first.mp4", "key": "first"},
                    {"url": "https://cdn.example/videos/second.mp4", "key": "second"},
                ],
            ):
                result = app.persist_generated_videos(videos, output_dir)

            self.assertEqual(
                [video["oss_url"] for video in result],
                [
                    "https://cdn.example/videos/first.mp4",
                    "https://cdn.example/videos/second.mp4",
                ],
            )
            self.assertEqual(
                [video["sequence"] for video in result],
                [["first.jpg"], ["second.jpg"]],
            )
            self.assertFalse(
                os.path.exists(os.path.join(output_dir, "first.mp4"))
            )
            self.assertFalse(
                os.path.exists(os.path.join(output_dir, "second.mp4"))
            )

    def test_persist_generated_videos_cleans_remaining_files_when_upload_fails(self):
        videos = [
            {"video_name": "first.mp4"},
            {"video_name": "second.mp4"},
        ]

        with tempfile.TemporaryDirectory() as output_dir:
            for video in videos:
                with open(os.path.join(output_dir, video["video_name"]), "wb") as file:
                    file.write(b"mp4")

            with patch(
                "app.upload_video_to_oss",
                side_effect=RuntimeError("OSS unavailable"),
            ):
                with self.assertRaises(RuntimeError):
                    app.persist_generated_videos(videos, output_dir)

            self.assertFalse(
                os.path.exists(os.path.join(output_dir, "first.mp4"))
            )
            self.assertFalse(
                os.path.exists(os.path.join(output_dir, "second.mp4"))
            )

    def test_generation_cleans_output_when_ffmpeg_returns_false(self):
        with tempfile.TemporaryDirectory() as output_dir:
            generator = app.WebVideoGenerator.__new__(app.WebVideoGenerator)
            generator.user_folders = {
                "music": output_dir,
                "background": output_dir,
                "output": output_dir,
            }
            generator.get_images = Mock(
                side_effect=lambda slot: [] if slot == "fixed" else ["one.jpg"]
            )
            generator.clear_user_upload_folders = Mock()
            generator.generator = Mock()

            def create_failed_video(*_args, **_kwargs):
                with open(os.path.join(output_dir, "one.mp4"), "wb") as file:
                    file.write(b"partial")
                return False

            generator.generator.create_video.side_effect = create_failed_video

            result = generator.generate_videos(duration=0.7)

            self.assertTrue(result["success"])
            self.assertFalse(os.path.exists(os.path.join(output_dir, "one.mp4")))


if __name__ == "__main__":
    unittest.main()
