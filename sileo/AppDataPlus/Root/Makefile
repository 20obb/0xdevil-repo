# as sudo and the helper of Sileo are: iOS starts no programs of others that are arm64e
override ARCHS = arm64
include $(THEOS)/makefiles/common.mk

TOOL_NAME = appdataplus-root
appdataplus-root_FILES = main.c
appdataplus-root_INSTALL_PATH = /usr/libexec
appdataplus-root_CODESIGN_FLAGS = -Sentitlements.plist
include $(THEOS_MAKE_PATH)/tool.mk

