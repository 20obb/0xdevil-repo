#import <Preferences/PSListController.h>
#define ID CFSTR("com.0xdevil.appdataplus")

@interface ADPRootListController : PSListController
@end
@implementation ADPRootListController
- (NSArray *)specifiers { if (!_specifiers) _specifiers = [self loadSpecifiersFromPlistName:@"Root" target:self]; return _specifiers; }
- (void)openFiles {            // the tweak opens its window whenever "files" changes
    id was = CFBridgingRelease(CFPreferencesCopyAppValue(CFSTR("files"), ID)); CFPreferencesSetAppValue(CFSTR("files"), (was ? [was boolValue] : YES) ? kCFBooleanFalse : kCFBooleanTrue, ID); CFPreferencesAppSynchronize(ID);
    CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFSTR("com.0xdevil.appdataplus/changed"), NULL, NULL, YES);
}
@end
