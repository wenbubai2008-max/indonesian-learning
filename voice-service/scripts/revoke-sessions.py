#!/usr/bin/env python3
"""Revoke all voice-service sessions without changing the password.

    python3 voice-service/scripts/revoke-sessions.py

Bumps the Firestore revoke version; every issued token stops working and
users must enter the access password again.
"""
import importlib.util
import os
import sys

spec = importlib.util.spec_from_file_location(
    "set_access_password",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "set-access-password.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

if __name__ == "__main__":
    version = mod.firestore_bump_revoke_version(mod.PROJECT)
    print(f"会话撤销版本已提升至 {version}，所有旧登录 token 立即失效。")
    sys.exit(0)
