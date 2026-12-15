"""Runs a script under bdb and lets Quadra drive it over a local socket."""

import bdb
import builtins
import json
import os
import queue
import reprlib
import socket
import sys
import threading
import traceback
import types

port, token = os.environ.pop("QUADRA_DEBUG").split(":")
home = os.path.normcase(os.path.abspath(os.environ.pop("QUADRA_ROOT"))) + os.sep
link = socket.create_connection(("127.0.0.1", int(port)))
incoming = link.makefile("r", encoding="utf-8")


def send(**message):
    link.sendall((json.dumps(message) + "\n").encode())


brief = reprlib.Repr()
brief.maxstring = brief.maxother = 120
HIDDEN = (types.ModuleType, types.FunctionType, type)


def variables(frame):
    found = []
    for name, value in list(frame.f_locals.items()):
        if name.startswith(("__", ".")) or isinstance(value, HIDDEN):
            continue
        try:
            shown = brief.repr(value)
        except Exception:
            shown = "(cannot be shown)"
        found.append({"name": name, "value": shown})
    return found[:100]


class Debugger(bdb.Bdb):
    def __init__(self):
        super().__init__()
        self.started = False
        self.leaving = None
        self.steps = queue.Queue()

    def mine(self, frame):
        return os.path.normcase(frame.f_code.co_filename).startswith(home)

    def set_points(self, points):
        self.clear_all_breaks()
        for point in points:
            self.set_break(point["file"], point["line"])

    def user_line(self, frame):
        first, self.started = not self.started, True
        # bdb also stops on the very first line, which nobody asked for
        if first and not self.break_here(frame):
            self.set_continue()
        elif not self.mine(frame):
            # Stepped into a library, run until it comes back
            self.set_return(frame)
        else:
            self.pause(frame, "breakpoint" if self.break_here(frame) else "step")

    def user_return(self, frame, value):
        # Stepping out stops back at the call, even with no further line there to stop on
        if frame is self.leaving and self.mine(frame.f_back):
            self.pause(frame.f_back, "step")

    def pause(self, top, reason, message=""):
        frames = []
        frame = top
        while frame:
            if self.mine(frame):
                name = frame.f_code.co_name
                frames.append(
                    {
                        "name": "(top level)" if name == "<module>" else name,
                        "file": frame.f_code.co_filename,
                        "line": frame.f_lineno,
                        "locals": variables(frame),
                    }
                )
            frame = frame.f_back
        sys.stdout.flush()
        send(event="paused", reason=reason, message=message, frames=frames)

        step = self.steps.get()
        self.leaving = top if step == "out" else None
        if step == "over":
            self.set_next(top)
        elif step == "into":
            self.set_step()
        elif step == "out":
            self.set_return(top)
        else:
            self.set_continue()


def listen():
    for line in incoming:
        message = json.loads(line)
        if message["cmd"] == "breakpoints":
            debugger.set_points(message["list"])
        else:
            debugger.steps.put(message["cmd"])


def main():
    script = os.path.abspath(sys.argv[1])
    sys.argv = sys.argv[1:]
    sys.path[0] = os.path.dirname(script)
    module = types.ModuleType("__main__")
    module.__dict__.update(__file__=script, __builtins__=builtins)
    sys.modules["__main__"] = module

    try:
        with open(script, "rb") as file:
            code = compile(file.read(), script, "exec")
    except SyntaxError as error:
        traceback.print_exception(type(error), error, None)
        sys.exit(1)

    try:
        debugger.run(code, module.__dict__)
    except SystemExit:
        raise
    except BaseException as error:
        # Leave the debugger's own frames out of the report
        trace = error.__traceback__
        while trace and trace.tb_frame.f_code.co_filename != script:
            trace = trace.tb_next
        traceback.print_exception(type(error), error, trace)
        deepest = None
        while trace:
            if debugger.mine(trace.tb_frame):
                deepest = trace.tb_frame
            trace = trace.tb_next
        if deepest:
            debugger.pause(deepest, "exception", f"{type(error).__name__}: {error}")
        sys.exit(1)


send(token=token)
debugger = Debugger()
# The first message is always the breakpoints
debugger.set_points(json.loads(incoming.readline())["list"])
threading.Thread(target=listen, daemon=True).start()
main()
