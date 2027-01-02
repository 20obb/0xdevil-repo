THEOS_PACKAGE_SCHEME ?= rootless
TARGET := iphone:clang:latest:15.0
ARCHS = arm64 arm64e
INSTALL_TARGET_PROCESSES = SpringBoard
include $(THEOS)/makefiles/common.mk

TWEAK_NAME = AppDataPlus
AppDataPlus_FILES = Tweak.x
AppDataPlus_CFLAGS = -fobjc-arc
AppDataPlus_FRAMEWORKS = UIKit JavaScriptCore CoreMotion
include $(THEOS_MAKE_PATH)/tweak.mk

SUBPROJECTS += Prefs
include $(THEOS_MAKE_PATH)/aggregate.mk

# the script is the one of the JinSB version: one source for both
internal-stage::
	$(ECHO_NOTHING)mkdir -p "$(THEOS_STAGING_DIR)/Library/Application Support/AppDataPlus"$(ECHO_END)
	$(ECHO_NOTHING)cp ../../jinsb-source/tweaks/AppDataPlus/tweak.js "$(THEOS_STAGING_DIR)/Library/Application Support/AppDataPlus/"$(ECHO_END)
