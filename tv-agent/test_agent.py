"""Testes para handle_command e _mpv_running em agent.py."""
import sys
import types
import unittest
from unittest.mock import patch, MagicMock

# Stub das dependências antes de importar o módulo
for _mod in ('paho', 'paho.mqtt', 'paho.mqtt.client', 'psutil'):
    sys.modules.setdefault(_mod, types.ModuleType(_mod))
sys.modules['paho.mqtt.client'].Client = MagicMock  # type: ignore

import agent  # noqa: E402 — import after stubs


class TestHandleCommand(unittest.TestCase):

    @patch('agent.subprocess.Popen')
    @patch('agent._mpv_running', return_value=False)
    def test_start_spawns_mpv_when_not_running(self, _mock_running, mock_popen):
        agent.handle_command({'action': 'start'})
        mock_popen.assert_called_once()
        argv = mock_popen.call_args[0][0]
        self.assertEqual(argv[0], 'mpv')
        self.assertIn('--demuxer-max-bytes=500K', argv)
        self.assertIn('--fullscreen', argv)

    @patch('agent.subprocess.Popen')
    @patch('agent._mpv_running', return_value=True)
    def test_start_skips_when_mpv_already_running(self, _mock_running, mock_popen):
        agent.handle_command({'action': 'start'})
        mock_popen.assert_not_called()

    @patch('agent.subprocess.run')
    def test_stop_calls_pkill_exact(self, mock_run):
        agent.handle_command({'action': 'stop'})
        mock_run.assert_called_once_with(['pkill', '--exact', 'mpv'], check=False)

    @patch('agent.subprocess.Popen')
    @patch('agent.subprocess.run')
    def test_unknown_action_does_nothing(self, mock_run, mock_popen):
        agent.handle_command({'action': 'restart'})
        mock_popen.assert_not_called()
        mock_run.assert_not_called()

    @patch('agent.subprocess.Popen')
    @patch('agent.subprocess.run')
    def test_missing_action_does_nothing(self, mock_run, mock_popen):
        agent.handle_command({})
        mock_popen.assert_not_called()
        mock_run.assert_not_called()


class TestMpvRunning(unittest.TestCase):

    @patch('agent.subprocess.run')
    def test_returns_true_when_pgrep_exits_0(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0)
        self.assertTrue(agent._mpv_running())
        mock_run.assert_called_once_with(['pgrep', '--exact', 'mpv'], capture_output=True)

    @patch('agent.subprocess.run')
    def test_returns_false_when_pgrep_exits_1(self, mock_run):
        mock_run.return_value = MagicMock(returncode=1)
        self.assertFalse(agent._mpv_running())


if __name__ == '__main__':
    unittest.main()
