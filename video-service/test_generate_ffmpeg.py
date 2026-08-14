import unittest
import subprocess
from threading import Event, Thread
from unittest.mock import Mock, patch

from app import WebVideoGenerator, app


class GeneratorWithoutFfmpeg:
    user_folders = {
        "music": "/tmp/music",
        "output": "/tmp/output",
    }

    def check_ffmpeg(self):
        return False

    def generate_videos(self, *args, **kwargs):
        raise AssertionError("generate_videos should not run when FFmpeg is unavailable")


class GenerateVideoFfmpegTest(unittest.TestCase):
    @staticmethod
    def _persist_without_files(videos, _output_dir, upload_headers=None):
        return [
            {
                **video,
                "oss_url": f"https://cdn.example/{video['video_name']}",
            }
            for video in videos
        ]

    def test_generate_returns_json_when_ffmpeg_is_unavailable(self):
        client = app.test_client()

        with patch("app.WebVideoGenerator", return_value=GeneratorWithoutFfmpeg()):
            response = client.post(
                "/api/generate",
                json={
                    "duration": 0.7,
                    "rotation_mode": False,
                },
                headers={"X-Session-ID": "sid_test_ffmpeg"},
            )

        self.assertEqual(response.status_code, 500)
        self.assertTrue(response.is_json)
        data = response.get_json()
        self.assertFalse(data["success"])
        self.assertIn("FFmpeg", data["message"])

    def test_generation_does_not_rewrite_concurrent_ffmpeg_check(self):
        generation_started = Event()
        allow_generation_to_finish = Event()

        class BlockingVideoGenerator:
            def __init__(self):
                self._run_subprocess = self.run_subprocess

            def run_subprocess(self, cmd, *args, **kwargs):
                generation_started.set()
                allow_generation_to_finish.wait(timeout=2)
                return subprocess.CompletedProcess(cmd, 0)

            def create_video(self, *args, **kwargs):
                self._run_subprocess(["ffmpeg", "-y", "output.mp4"])
                return True

        folders = {
            "fixed": "/tmp/fixed",
            "variable": "/tmp/variable",
            "music": "/tmp/music",
            "background": "/tmp/background",
            "output": "/tmp/output",
        }
        ffmpeg_check = Mock(return_value=subprocess.CompletedProcess(["ffmpeg", "-version"], 0))

        with patch("app.ensure_user_folders", return_value=folders), \
             patch("app.VideoGenerator", BlockingVideoGenerator), \
             patch("app.subprocess.run", ffmpeg_check):
            generator = WebVideoGenerator("sid_concurrent_test")
            generation_thread = Thread(
                target=generator.generator.create_video,
                args=(["image.jpg"], [], "output", 0.7),
            )
            generation_thread.start()
            self.assertTrue(generation_started.wait(timeout=1))

            self.assertTrue(generator.check_ffmpeg())
            ffmpeg_check.assert_called_once_with(
                ["ffmpeg", "-version"], capture_output=True, check=True
            )

            allow_generation_to_finish.set()
            generation_thread.join(timeout=2)
            self.assertFalse(generation_thread.is_alive())

    def test_same_filenames_in_variable_and_fixed_are_not_duplicated(self):
        generator = WebVideoGenerator.__new__(WebVideoGenerator)
        generator.user_folders = {
            "music": "/tmp/music",
            "background": "/tmp/background",
            "output": "/tmp/output",
        }
        generator.get_images = Mock(side_effect=lambda slot: ["same.jpg", "other.jpg"])
        generator.clear_user_upload_folders = Mock()
        generator.generator = Mock()
        generator.generator.generate_rotation_videos.return_value = [
            ["same.jpg", "same.jpg", "other.jpg"]
        ]
        generator.generator.create_video.return_value = True

        with patch("app.persist_generated_videos", self._persist_without_files):
            result = generator.generate_videos(duration=0.7)

        self.assertTrue(result["success"])
        generator.generator.create_video.assert_called_once_with(
            ["same.jpg"],
            ["same.jpg", "other.jpg"],
            "same",
            0.7,
            None,
            None,
            False,
            None,
        )

    def test_without_fixed_images_each_variable_image_leads_one_full_video(self):
        generator = WebVideoGenerator.__new__(WebVideoGenerator)
        generator.user_folders = {
            "music": "/tmp/music",
            "background": "/tmp/background",
            "output": "/tmp/output",
        }
        variable_images = ["one.jpg", "two.jpg", "three.jpg", "four.jpg"]
        generator.get_images = Mock(side_effect=lambda slot: [] if slot == "fixed" else variable_images)
        generator.clear_user_upload_folders = Mock()
        generator.generator = Mock()
        generator.generator.create_video.return_value = True

        with patch("app.persist_generated_videos", self._persist_without_files):
            result = generator.generate_videos(duration=0.7)

        self.assertTrue(result["success"])
        self.assertEqual(len(result["videos"]), 4)
        sequences = [call.args[0] for call in generator.generator.create_video.call_args_list]
        self.assertEqual(sequences, [
            ["one.jpg", "two.jpg", "three.jpg", "four.jpg"],
            ["two.jpg", "one.jpg", "three.jpg", "four.jpg"],
            ["three.jpg", "one.jpg", "two.jpg", "four.jpg"],
            ["four.jpg", "one.jpg", "two.jpg", "three.jpg"],
        ])
        self.assertTrue(all(call.args[1] == [] for call in generator.generator.create_video.call_args_list))

    def test_without_fixed_images_each_three_image_group_leads_one_full_video(self):
        generator = WebVideoGenerator.__new__(WebVideoGenerator)
        generator.user_folders = {
            "music": "/tmp/music",
            "background": "/tmp/background",
            "output": "/tmp/output",
        }
        variable_images = [f"{index}.jpg" for index in range(1, 10)]
        generator.get_images = Mock(side_effect=lambda slot: [] if slot == "fixed" else variable_images)
        generator.clear_user_upload_folders = Mock()
        generator.generator = Mock()
        generator.generator.create_video.return_value = True

        with patch("app.persist_generated_videos", self._persist_without_files):
            result = generator.generate_videos(duration=0.7, rotation_mode=True)

        self.assertTrue(result["success"])
        self.assertEqual(len(result["videos"]), 3)
        sequences = [call.args[0] for call in generator.generator.create_video.call_args_list]
        self.assertEqual(sequences, [
            ["1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg", "6.jpg", "7.jpg", "8.jpg", "9.jpg"],
            ["4.jpg", "5.jpg", "6.jpg", "1.jpg", "2.jpg", "3.jpg", "7.jpg", "8.jpg", "9.jpg"],
            ["7.jpg", "8.jpg", "9.jpg", "1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg", "6.jpg"],
        ])
        self.assertTrue(all(call.args[1] == [] for call in generator.generator.create_video.call_args_list))

    def test_existing_ffmpeg_duration_is_not_replaced(self):
        captured_commands = []

        class DurationVideoGenerator:
            def __init__(self):
                self._run_subprocess = self.run_subprocess

            def run_subprocess(self, cmd, *args, **kwargs):
                captured_commands.append(cmd)
                return subprocess.CompletedProcess(cmd, 0)

            def create_video(self, *args, **kwargs):
                self._run_subprocess([
                    "ffmpeg", "-y", "-loop", "1", "-t", "0.7",
                    "-i", "image.jpg", "output.mp4",
                ])
                return True

        folders = {
            "fixed": "/tmp/fixed",
            "variable": "/tmp/variable",
            "music": "/tmp/music",
            "background": "/tmp/background",
            "output": "/tmp/output",
        }

        with patch("app.ensure_user_folders", return_value=folders), \
             patch("app.VideoGenerator", DurationVideoGenerator):
            generator = WebVideoGenerator("sid_duration_test")
            generator.generator.create_video(["image.jpg"], [], "output", 0.7)

        self.assertEqual(captured_commands[0].count("-t"), 1)
        duration_index = captured_commands[0].index("-t")
        self.assertEqual(captured_commands[0][duration_index + 1], "0.7")


if __name__ == "__main__":
    unittest.main()
