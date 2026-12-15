"""Runs inside gdb: stops the program at breakpoints and lets Quadra drive it.

gdb shares the program's output, so it is started with its own messages logged
to NUL. That has to be on the command line, a script cannot make it stick.
"""

import json
import os
import socket

import gdb

port, token = os.environ.pop("QUADRA_DEBUG").split(":")
home = os.path.normcase(os.path.abspath(os.environ.pop("QUADRA_ROOT"))) + os.sep
link = socket.create_connection(("127.0.0.1", int(port)))
incoming = link.makefile("r", encoding="utf-8")


def send(**message):
    link.sendall((json.dumps(message) + "\n").encode())


breakpoints = []
ending = {"code": None, "signal": "", "reason": "step"}


def set_breakpoints(points):
    for old in breakpoints:
        old.delete()
    breakpoints.clear()
    for point in points:
        source = point["file"].replace("\\", "/")
        breakpoints.append(gdb.Breakpoint(source=source, line=point["line"]))


def stopped(event):
    ending["reason"] = "breakpoint" if isinstance(event, gdb.BreakpointEvent) else "step"
    signal = event.stop_signal if isinstance(event, gdb.SignalEvent) else ""
    ending["signal"] = "" if signal == "SIGTRAP" else signal


def exited(event):
    ending["code"] = getattr(event, "exit_code", None)


def path_of(frame):
    symtab = frame.find_sal().symtab
    return os.path.normpath(symtab.fullname()) if symtab else ""


def mine(frame):
    return os.path.normcase(path_of(frame)).startswith(home)


def variables(frame):
    found = {}
    try:
        block = frame.block()
    except RuntimeError:
        return []
    while block:
        for symbol in block:
            if (symbol.is_variable or symbol.is_argument) and symbol.name not in found:
                try:
                    shown = str(symbol.value(frame))
                except gdb.error:
                    shown = "(cannot be read)"
                found[symbol.name] = shown[:160]
        if block.function:
            break
        block = block.superblock
    return [{"name": name, "value": value} for name, value in found.items()][:100]


def user_frames():
    frames = []
    frame = gdb.newest_frame()
    while frame:
        if mine(frame):
            frames.append(
                {
                    "name": frame.name() or "?",
                    "file": path_of(frame),
                    "line": frame.find_sal().line,
                    "locals": variables(frame),
                }
            )
        frame = frame.older()
    return frames


def next_step():
    """Waits for a step, applying any breakpoint changes sent before it."""
    for line in incoming:
        message = json.loads(line)
        if message["cmd"] != "breakpoints":
            return message["cmd"]
        set_breakpoints(message["list"])
    return "continue"


def debug():
    send(token=token)
    for setting in (
        "confirm off",
        "breakpoint pending on",
        "print elements 60",
        "print null-stop on",
    ):
        gdb.execute("set " + setting)
    gdb.events.stop.connect(stopped)
    gdb.events.exited.connect(exited)
    # The first message is always the breakpoints
    set_breakpoints(json.loads(incoming.readline())["list"])

    gdb.execute("run")
    while gdb.selected_inferior().pid:
        signal = ending["signal"]
        frames = user_frames()
        if not signal and not mine(gdb.newest_frame()):
            # In a library: go back to the caller, or on past the end of main
            gdb.execute("finish" if frames else "continue")
            continue
        reason = "exception" if signal else ending["reason"]
        send(event="paused", reason=reason, message=signal, frames=frames)

        step = next_step()
        caller = gdb.newest_frame().older()
        if signal:
            # There is no going on after a crash
            gdb.execute("kill")
        elif step == "over":
            gdb.execute("next")
        elif step == "into":
            gdb.execute("step")
        elif step == "out" and caller and mine(caller):
            gdb.execute("finish")
        else:
            gdb.execute("continue")


debug()
# A program killed by a crash has no exit code of its own
code = ending["code"]
if code is None:
    code = -1073741819 if ending["signal"] == "SIGSEGV" else 1
gdb.execute(f"quit {code}")
