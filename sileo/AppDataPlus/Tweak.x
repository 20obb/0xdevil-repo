// App Data Plus for a jailbreak: runs the tweak.js of the JinSB version inside SpringBoard. This file is only what JinSB
// gives a script there (cls, hook, after, every, pref, onPrefs, onSwitch, whenGone, log, device), as far as that script uses it.
#import <UIKit/UIKit.h>
#import <JavaScriptCore/JavaScriptCore.h>
#import <objc/runtime.h>
#import <rootless.h>

#define ID "com.0xdevil.appdataplus"
static JSContext *gContext; static NSMutableDictionary<NSString *, JSValue *> *gHooks; static NSMutableArray<JSValue *> *gOnPrefs;

// ---------------- values ----------------
@interface ADPBox : NSObject          // an object on its way through JavaScript, which must not convert it
@property (nonatomic, strong) id object;
@end
@implementation ADPBox
@end

static JSValue *boxed(id o) { ADPBox *box = [ADPBox new]; box.object = o; return [gContext[@"__wrap"] callWithArguments:@[box]]; }
static JSValue *toJS(id o) {
    if (!o || o == NSNull.null) return [JSValue valueWithNullInContext:gContext];
    if (!object_isClass(o)) {
        if ([o isKindOfClass:NSString.class]) return [JSValue valueWithObject:[o copy] inContext:gContext];
        if ([o isKindOfClass:NSNumber.class]) return CFGetTypeID((__bridge CFTypeRef)o) == CFBooleanGetTypeID() ? [JSValue valueWithBool:[o boolValue] inContext:gContext] : [JSValue valueWithDouble:[o doubleValue] inContext:gContext];
        if ([o isKindOfClass:NSArray.class]) { JSValue *a = [JSValue valueWithNewArrayInContext:gContext]; NSUInteger i = 0; for (id e in o) a[i++] = toJS(e); return a; }
        if ([o isKindOfClass:NSDictionary.class]) { JSValue *d = [JSValue valueWithNewObjectInContext:gContext]; for (id k in o) d[[k description]] = toJS(o[k]); return d; }
    }
    return boxed(o);
}
static id fromJS(JSValue *v) {
    if (!v || v.isNull || v.isUndefined) return nil;
    if (v.isString) return v.toString;
    if (v.isBoolean) return @(v.toBool);
    if (v.isNumber) return v.toNumber;
    if (v.isArray) { NSMutableArray *a = [NSMutableArray array]; for (NSUInteger i = 0, n = [v[@"length"] toUInt32]; i < n; i++) [a addObject:fromJS(v[i]) ?: NSNull.null]; return a; }
    return [(ADPBox *)[v[@"__h"] toObjectOfClass:ADPBox.class] object];
}
static const char *plainType(const char *t) { while (*t && strchr("rnNoORV", *t)) t++; return t; }
static BOOL onlyDoubles(const char *t) {        // CGRect, UIEdgeInsets, CMAcceleration ...: the only structs the script uses
    const char *p = strchr(t, '='); if (*t != '{' || !p) return NO;
    for (p++; *p; p++) { if (*p == '{') { p = strchr(p, '='); if (!p) return NO; } else if (*p != 'd' && *p != '}') return NO; } return YES;
}
#define NUMBERS(X) X('c', char) X('C', unsigned char) X('s', short) X('S', unsigned short) X('i', int) X('I', unsigned) X('l', int) X('L', unsigned) X('q', long long) X('Q', unsigned long long) X('f', float) X('d', double) X('B', bool)
static JSValue *valueAt(const char *t, void *p) {
    t = plainType(t);
    if (*t == '@' || *t == '#') return toJS((__bridge id)*(void **)p);
    if (*t == ':') return toJS(*(SEL *)p ? NSStringFromSelector(*(SEL *)p) : nil);
    if (*t == 'B') return [JSValue valueWithBool:*(bool *)p inContext:gContext];
    if (onlyDoubles(t)) { NSUInteger size = 0; NSGetSizeAndAlignment(t, &size, NULL); JSValue *a = [JSValue valueWithNewArrayInContext:gContext]; for (NSUInteger i = 0; i < size / sizeof(double); i++) a[i] = @(((double *)p)[i]); return a; }
    switch (*t) {
#define X(c, type) case c: return [JSValue valueWithDouble:(double)*(type *)p inContext:gContext];
        NUMBERS(X)
#undef X
    }
    return [JSValue valueWithNullInContext:gContext];
}
static BOOL putValue(JSValue *v, const char *t, void *p, NSMutableArray *keep) {       // p is zeroed and large enough
    t = plainType(t); BOOL none = v.isNull || v.isUndefined;
    if (*t == '@' || *t == '#') { if (t[1] == '?' && !none) return NO; id o = fromJS(v); if (o) [keep addObject:o]; *(void **)p = (__bridge void *)o; return YES; }      // (a script has no blocks)
    if (*t == ':') { *(SEL *)p = v.isString ? NSSelectorFromString(v.toString) : NULL; return YES; }
    if (*t == '^') return none;
    if (onlyDoubles(t)) { NSUInteger size = 0; NSGetSizeAndAlignment(t, &size, NULL); if (!v.isArray || [v[@"length"] toUInt32] != size / sizeof(double)) return NO; for (NSUInteger i = 0; i < size / sizeof(double); i++) ((double *)p)[i] = [v[i] toDouble]; return YES; }
    double n = v.isBoolean ? v.toBool : v.toDouble;
    switch (*t) {
#define X(c, type) case c: *(type *)p = (type)n; return YES;
        NUMBERS(X)
#undef X
    }
    return NO;
}

// ---------------- messages ----------------
static BOOL family(NSString *sel, NSString *word) {       // as ARC reads names: "initWith...", not "initial"
    NSString *s = [sel stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"_"]]; if (![s hasPrefix:word]) return NO;
    return s.length == word.length || ![NSCharacterSet.lowercaseLetterCharacterSet characterIsMember:[s characterAtIndex:word.length]];
}
static JSValue *fail(NSString *why) { gContext.exception = [JSValue valueWithNewErrorFromMessage:why inContext:gContext]; return nil; }
static JSValue *sendMessage(JSValue *target, NSString *name, JSValue *args) {
    id object = [(ADPBox *)[target toObjectOfClass:ADPBox.class] object]; SEL sel = NSSelectorFromString(name); NSMethodSignature *sig = object ? [object methodSignatureForSelector:sel] : nil;
    if (!sig) return fail([@"no method " stringByAppendingString:name]);
    NSUInteger n = sig.numberOfArguments - 2, given = [args[@"length"] toUInt32]; if (n != given) return fail([NSString stringWithFormat:@"%@ takes %lu argument(s), %lu given", name, (unsigned long)n, (unsigned long)given]);
    NSInvocation *call = [NSInvocation invocationWithMethodSignature:sig]; call.selector = sel; __attribute__((objc_precise_lifetime)) NSMutableArray *keep = [NSMutableArray array];       // (until the call is over)
    for (NSUInteger i = 0; i < n; i++) {
        const char *t = [sig getArgumentTypeAtIndex:i + 2]; NSUInteger size = 0; NSGetSizeAndAlignment(t, &size, NULL); NSMutableData *room = [NSMutableData dataWithLength:MAX(size, 16)];
        if (!putValue(args[i], t, room.mutableBytes, keep)) return fail([NSString stringWithFormat:@"%@: argument %lu (type %s) cannot be given from a script", name, (unsigned long)i + 1, t]);
        [call setArgument:room.mutableBytes atIndex:i + 2];
    }
    BOOL init = family(name, @"init"), owned = init || family(name, @"alloc") || family(name, @"new") || family(name, @"copy") || family(name, @"mutableCopy"); if (init) CFRetain((__bridge CFTypeRef)object);       // (init takes its receiver)
    @try { [call invokeWithTarget:object]; } @catch (NSException *e) { return fail([NSString stringWithFormat:@"%@: %@", name, e.reason]); }
    const char *t = plainType(sig.methodReturnType); if (*t == 'v') return [JSValue valueWithUndefinedInContext:gContext];
    NSMutableData *room = [NSMutableData dataWithLength:MAX(sig.methodReturnLength, 16)]; [call getReturnValue:room.mutableBytes]; JSValue *result = family(name, @"alloc") ? boxed((__bridge id)*(void **)room.mutableBytes) : valueAt(t, room.mutableBytes);       // (before init nothing may be asked of it)
    if (owned && *t == '@') { void *p = *(void **)room.mutableBytes; if (p) CFRelease(p); }       // (the box holds it now)
    return result;
}

// ---------------- hooks ---------------- the seven the script asks for. One it does not know: hook() says false
// Nothing may touch JavaScript before start() or off the main thread: self, args and what orig gives stay plain objects until the script is known to run.
static id plain(id o) { return o ?: NSNull.null; }
static JSValue *run(NSString *key, id self, NSArray *args, id (^orig)(void)) {       // nil: the original has run and its result stands
    JSValue *fn = NSThread.isMainThread ? gHooks[key] : nil; if (!fn) { orig(); return nil; }
    __block BOOL called = NO; JSValue *(^once)(void) = ^JSValue *{ called = YES; return toJS(orig()); };
    NSMutableArray *given = [NSMutableArray arrayWithObjects:plain(toJS(self)), plain([JSValue valueWithObject:once inContext:gContext]), nil]; for (id o in args) [given addObject:plain(toJS(o))];
    JSValue *result = [fn callWithArguments:given];
    if (result && !result.isUndefined) return result;
    if (!called) orig(); return nil;       // (the script failed: iOS goes on as if it were not there)
}

%group always
%hook UIAlertController
- (void)_invokeHandlersForAction:(id)action { run(@"UIAlertController _invokeHandlersForAction:", self, @[plain(action)], ^id{ %orig; return nil; }); }
%end
%hook UIApplication
- (BOOL)sendAction:(SEL)action to:(id)target from:(id)sender forEvent:(UIEvent *)event { __block BOOL was = NO; JSValue *r = run(@"UIApplication sendAction:to:from:forEvent:", self, @[plain(action ? NSStringFromSelector(action) : nil), plain(target), plain(sender), plain(event)], ^id{ was = %orig; return @(was); }); return r ? r.toBool : was; }
%end
%hook SpringBoard
- (void)motionEnded:(UIEventSubtype)motion withEvent:(UIEvent *)event { run(@"SpringBoard motionEnded:withEvent:", self, @[@(motion), plain(event)], ^id{ %orig; return nil; }); }
%end
%end
%group focus
%hook SBKeyboardFocusCoordinator
- (BOOL)shouldAllowInteractionTrackingKeyboardFocusUpdateForWindow:(id)window { __block BOOL was = NO; JSValue *r = run(@"SBKeyboardFocusCoordinator shouldAllowInteractionTrackingKeyboardFocusUpdateForWindow:", self, @[plain(window)], ^id{ was = %orig; return @(was); }); return r ? r.toBool : was; }
%end
%end
%group shell
%hook SpringBoard
- (BOOL)_systemShellAllowsInteractionTrackingKeyboardFocusUpdateForWindow:(id)window { __block BOOL was = NO; JSValue *r = run(@"SpringBoard _systemShellAllowsInteractionTrackingKeyboardFocusUpdateForWindow:", self, @[plain(window)], ^id{ was = %orig; return @(was); }); return r ? r.toBool : was; }
%end
%end
%group icons
%hook SBHomeScreenController
- (id)iconManager:(id)manager applicationShortcutItemsForIconView:(id)view {
    __block id was = nil; JSValue *r = run(@"SBHomeScreenController iconManager:applicationShortcutItemsForIconView:", self, @[plain(manager), plain(view)], ^id{ was = %orig; return was; }); return r ? fromJS(r) : was;
}
- (BOOL)iconManager:(id)manager shouldActivateApplicationShortcutItem:(id)item atIndex:(NSUInteger)index forIconView:(id)view { __block BOOL was = NO; JSValue *r = run(@"SBHomeScreenController iconManager:shouldActivateApplicationShortcutItem:atIndex:forIconView:", self, @[plain(manager), plain(item), @(index), plain(view)], ^id{ was = %orig; return @(was); }); return r ? r.toBool : was; }
%end
%end

// ---------------- start ----------------
static BOOL has(NSString *cls, NSString *sel) { return [NSClassFromString(cls) instancesRespondToSelector:NSSelectorFromString(sel)]; }
static id setting(NSString *key) {
    static NSDictionary *standard; if (!standard) standard = @{ @"files": @YES, @"mode": @"Rootless", @"shake": @"Light", @"keyboard": @"iOS" };
    return CFBridgingRelease(CFPreferencesCopyAppValue((__bridge CFStringRef)key, CFSTR(ID))) ?: standard[key];
}
static void settingsChanged(CFNotificationCenterRef c, void *o, CFNotificationName n, const void *x, CFDictionaryRef i) {
    dispatch_async(dispatch_get_main_queue(), ^{ CFPreferencesAppSynchronize(CFSTR(ID)); for (JSValue *fn in gOnPrefs) [fn callWithArguments:@[]]; });
}
static NSTimer *timer(double seconds, BOOL repeats, JSValue *fn) {
    NSTimer *t = [NSTimer timerWithTimeInterval:MAX(seconds, 0.02) repeats:repeats block:^(NSTimer *x) { [fn callWithArguments:@[]]; }]; t.tolerance = repeats ? seconds / 10 : 0; [NSRunLoop.mainRunLoop addTimer:t forMode:NSRunLoopCommonModes]; return t;
}
static void setStarting(BOOL on) { CFPreferencesSetAppValue(CFSTR("starting"), on ? kCFBooleanTrue : NULL, CFSTR(ID)); CFPreferencesAppSynchronize(CFSTR(ID)); }
static void start(void) {
    // SpringBoard ended while this was starting the last time: once without it, so that it cannot go round and round
    if (setting(@"starting")) { setStarting(NO); NSLog(@"[AppDataPlus] SpringBoard ended within 5 s of its start: off until the next respring"); return; }
    setStarting(YES); dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ setStarting(NO); });
    NSString *path = ROOT_PATH_NS(@"/Library/Application Support/AppDataPlus/tweak.js"), *source = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil]; if (!source) { NSLog(@"[AppDataPlus] no %@", path); return; }
    gContext = [JSContext new]; gHooks = [NSMutableDictionary dictionary]; gOnPrefs = [NSMutableArray array];
    gContext.exceptionHandler = ^(JSContext *c, JSValue *e) { NSLog(@"[AppDataPlus] %@ (line %@)", e, e[@"line"]); c.exception = nil; };
    NSSet *known = [NSSet setWithArray:@[@"UIAlertController _invokeHandlersForAction:", @"UIApplication sendAction:to:from:forEvent:", @"SBKeyboardFocusCoordinator shouldAllowInteractionTrackingKeyboardFocusUpdateForWindow:", @"SpringBoard _systemShellAllowsInteractionTrackingKeyboardFocusUpdateForWindow:", @"SpringBoard motionEnded:withEvent:", @"SBHomeScreenController iconManager:applicationShortcutItemsForIconView:", @"SBHomeScreenController iconManager:shouldActivateApplicationShortcutItem:atIndex:forIconView:"]];
    gContext[@"__send"] = ^JSValue *(JSValue *target, NSString *name, JSValue *args) { return sendMessage(target, name, args); };
    gContext[@"cls"] = ^JSValue *(NSString *name) { return toJS(NSClassFromString(name)); };
    gContext[@"hook"] = ^BOOL(NSString *cls, NSString *sel, JSValue *fn) { NSString *key = [NSString stringWithFormat:@"%@ %@", cls, sel]; if (![known containsObject:key] || !has(cls, sel)) { NSLog(@"[AppDataPlus] hook: no %@", key); return NO; } gHooks[key] = fn; return YES; };
    gContext[@"after"] = ^(double s, JSValue *fn) { timer(s, NO, fn); };
    gContext[@"every"] = ^JSValue *(double s, JSValue *fn) { NSTimer *t = timer(s, YES, fn); return [JSValue valueWithObject:^{ [t invalidate]; } inContext:gContext]; };
    gContext[@"pref"] = ^JSValue *(NSString *key) { return toJS(setting(key)); };
    gContext[@"onPrefs"] = ^(JSValue *fn) { [gOnPrefs addObject:fn]; };
    gContext[@"onSwitch"] = ^{}; gContext[@"whenGone"] = ^{};          // (a tweak of a jailbreak ends with SpringBoard)
    gContext[@"log"] = ^{ NSLog(@"[AppDataPlus] %@", [[JSContext currentArguments] componentsJoinedByString:@" "]); };
    gContext[@"device"] = @{ @"scale": @(UIScreen.mainScreen.scale), @"jailbreak": @YES };
    // "_" stands for ":" but for those a name begins with, as in JinSB
    [gContext evaluateScript:@"function __wrap(h) { return new Proxy({}, { get(t, k) { if (k === '__h') return h; if (k === 'call') return (s, ...a) => __send(h, s, a); if (k === 'toString' || k === Symbol.toPrimitive) return () => String(__send(h, 'description', [])); if (typeof k !== 'string' || k === 'then' || k === 'toJSON') return undefined; return (...a) => __send(h, a.length ? k.replace(/^(_*)(.*)$/, (m, lead, rest) => lead + rest.replace(/_/g, ':')) : k, a); } }); }"];
    [gContext evaluateScript:[NSString stringWithFormat:@"(function () {%@\n})()", source] withSourceURL:[NSURL fileURLWithPath:path]];
    CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, settingsChanged, CFSTR(ID "/changed"), NULL, CFNotificationSuspensionBehaviorCoalesce);
}
%ctor {
    %init(always);      // (what this iOS does not have is left alone)
    if (has(@"SBKeyboardFocusCoordinator", @"shouldAllowInteractionTrackingKeyboardFocusUpdateForWindow:")) %init(focus);
    if (has(@"SpringBoard", @"_systemShellAllowsInteractionTrackingKeyboardFocusUpdateForWindow:")) %init(shell);
    if (has(@"SBHomeScreenController", @"iconManager:applicationShortcutItemsForIconView:") && has(@"SBHomeScreenController", @"iconManager:shouldActivateApplicationShortcutItem:atIndex:forIconView:")) %init(icons);
    // the script wants a running SpringBoard with its scene
    [NSNotificationCenter.defaultCenter addObserverForName:UIApplicationDidFinishLaunchingNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *n) { dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ start(); }); }];
}
