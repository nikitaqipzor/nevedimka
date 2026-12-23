"""A private Windows Job limits this renderer and all its child processes."""
import ctypes as c
from ctypes import wintypes as w
import os


def limit():
    if os.name != "nt":
        raise OSError("Windows required")
    k = c.WinDLL("kernel32",use_last_error=True)
    k.CreateJobObjectW.restype = w.HANDLE
    handle = w.HANDLE(k.CreateJobObjectW(None,None))
    # JOBOBJECT_EXTENDED_LIMIT_INFORMATION, Windows x64.
    if c.sizeof(c.c_void_p)!=8 or not handle:
        raise OSError("job")
    data = c.create_string_buffer(144)
    c.c_uint32.from_buffer(data,16).value = 0x2000 | 0x200  # kill on close, job memory
    c.c_uint64.from_buffer(data,120).value = 5*1024**3
    if not k.SetInformationJobObject(handle,9,data,len(data)) or not k.AssignProcessToJobObject(handle,w.HANDLE(-1)):
        raise OSError("job limit")
    return handle


def peak(handle):
    data = c.create_string_buffer(144)
    if c.WinDLL("kernel32").QueryInformationJobObject(handle,9,data,len(data),None):
        return c.c_uint64.from_buffer(data,136).value
    return None
