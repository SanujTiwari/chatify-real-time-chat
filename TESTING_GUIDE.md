# Chatify 2.0 - Testing Guide

## 🧪 Testing Checklist

### 1. Video Call - Auto-Hide Controls
**Purpose**: Verify that video call controls auto-hide after 3 seconds and can be toggled back

**Steps**:
1. ✅ Open Chatify application
2. ✅ Initiate a video call with a friend
3. ✅ Accept the call (or use test mode if available)
4. ✅ Observe controls at the bottom (Mute, Camera, Speaker, End Call buttons)
5. ✅ Wait 3 seconds - controls should fade out (opacity becomes 0)
6. ✅ Tap anywhere on the video - controls should fade back in
7. ✅ Wait another 3 seconds - controls should fade out again
8. ✅ Verify smooth fade transition (not instant)

**Expected Results**:
- Controls visible when call starts ✓
- Controls fade out after 3 seconds ✓
- Tap brings controls back ✓
- Fade animation is smooth ✓
- Buttons remain functional while hidden (via click-through) ✓

**Edge Cases to Test**:
- Multiple taps in quick succession
- Tapping while controls already fading
- Tapping then waiting 3 seconds again
- Switching between cameras doesn't reset timer
- Screen share toggle works properly

---

### 2. Call Modal - Header Update
**Purpose**: Verify call header has back arrow and no menu dropdown

**Steps**:
1. ✅ Initiate any call (voice or video)
2. ✅ Look at top-left corner of call modal
3. ✅ Verify back arrow button is present
4. ✅ Click back arrow button
5. ✅ Call should minimize to small window (top-right corner)
6. ✅ Verify no menu button (three dots) in top-right anymore

**Expected Results**:
- Back arrow visible in top-left ✓
- Back arrow button is clickable ✓
- Clicking minimizes call correctly ✓
- No menu dropdown button visible ✓
- Call continues in minimized mode ✓

**Edge Cases**:
- Minimize then return to full view
- Minimize during active call
- Minimize during incoming call

---

### 3. Chat Theme in Friend Profile
**Purpose**: Verify users can select chat themes when viewing friend profile

**Steps**:
1. ✅ Open chat with a friend
2. ✅ Click on friend's name or avatar in the header
3. ✅ Verify UserProfileModal slides in from right
4. ✅ Scroll down in profile modal
5. ✅ Look for "Chat Theme" section
6. ✅ Click palette icon to open theme picker
7. ✅ Select a different theme color (e.g., Purple, Pink)
8. ✅ Verify message bubbles change color
9. ✅ Close profile modal
10. ✅ Verify theme persists for this chat
11. ✅ Switch to another chat
12. ✅ Come back to first friend - theme should still be there

**Expected Results**:
- Profile modal opens smoothly ✓
- Chat Theme section visible ✓
- Palette icon opens theme selector ✓
- Theme selector shows all available colors ✓
- Selecting theme updates chat immediately ✓
- Theme persists when switching chats ✓
- Theme doesn't affect other chats ✓

**Edge Cases**:
- Change theme for multiple friends
- Upload wallpaper alongside theme
- Remove wallpaper
- Switch themes multiple times

---

### 4. Floating Action Button (FAB) Management
**Purpose**: Verify FAB shows in chat list but hides in individual chats

**Steps**:
1. ✅ Open Chatify and navigate to Chats screen
2. ✅ Verify "+" button (FAB) is visible in bottom-right
3. ✅ Click on a chat to open conversation
4. ✅ Verify "+" button is now hidden
5. ✅ Click back arrow to return to chat list
6. ✅ Verify "+" button is visible again

**Expected Results**:
- FAB visible in chat list ✓
- FAB hidden when in individual chat ✓
- FAB reappears when returning to list ✓
- FAB functionality works when visible ✓

**Edge Cases**:
- FAB visibility with empty chat list
- FAB visibility with single chat
- Fast navigation (open/close multiple chats quickly)

---

### 5. Settings Page - Simplified Design
**Purpose**: Verify settings page is clean and simplified

**Steps**:
1. ✅ Navigate to Settings tab
2. ✅ Verify clean, minimal layout
3. ✅ Check profile picture section
4. ✅ Verify name/username fields are editable
5. ✅ Verify dark mode toggle works
6. ✅ Test profile picture upload
7. ✅ Verify logout button and confirmation

**Expected Results**:
- Settings page loads cleanly ✓
- Minimal, non-cluttered design ✓
- All essential features present ✓
- Profile picture upload works ✓
- Name/username editing works ✓
- Dark mode toggle functional ✓
- Logout with confirmation works ✓

---

### 6. Navigation
**Purpose**: Verify smooth navigation between all screens

**Steps**:
1. ✅ Navigate between Chats, Updates, Calls, Settings tabs
2. ✅ Verify smooth transitions
3. ✅ Verify active tab is highlighted in cyan
4. ✅ Check responsive design on mobile/tablet
5. ✅ Verify no overlapping elements

**Expected Results**:
- Smooth tab transitions ✓
- Active tab clearly highlighted ✓
- No flickering ✓
- Works on all screen sizes ✓

---

### 7. Voice Calls - Control Behavior
**Purpose**: Verify voice calls don't have auto-hide behavior

**Steps**:
1. ✅ Initiate voice call
2. ✅ Verify controls are visible
3. ✅ Wait 3+ seconds
4. ✅ Verify controls remain visible (don't fade out)
5. ✅ Verify all buttons remain accessible

**Expected Results**:
- Voice call controls always visible ✓
- No auto-hide for voice calls ✓
- All controls accessible ✓

---

## 🎯 Performance Tests

### Load Time
- [ ] App loads in under 3 seconds
- [ ] No console errors on page load
- [ ] No console warnings related to our changes

### Responsiveness
- [ ] Smooth interactions (no lag)
- [ ] Buttons respond instantly
- [ ] Animations are fluid
- [ ] No jank during theme switches

### Memory Usage
- [ ] No memory leaks when switching chats
- [ ] No memory leaks when starting/ending calls
- [ ] No memory leaks when minimizing calls

---

## 📱 Cross-Device Testing

### Mobile (iPhone/Android)
- [ ] All features work on mobile
- [ ] Touch events work correctly
- [ ] No horizontal scrolling
- [ ] Safe area respected
- [ ] Buttons easily tappable (not too small)

### Tablet
- [ ] Responsive layout works
- [ ] All features accessible
- [ ] Good use of screen space
- [ ] Touch gestures work smoothly

### Desktop
- [ ] All features work
- [ ] Mouse interactions smooth
- [ ] Hover effects work
- [ ] Keyboard navigation works

---

## 🔍 Quality Assurance Checklist

- [ ] No broken links
- [ ] No console errors
- [ ] No console warnings (except expected ones)
- [ ] All text readable
- [ ] All icons clear and visible
- [ ] Color contrast adequate
- [ ] No horizontal overflow
- [ ] No overlapping elements
- [ ] All buttons accessible via keyboard
- [ ] All modals have close buttons

---

## 📋 Regression Testing

**Existing Features to Verify**:
- [ ] Authentication still works
- [ ] Message sending/receiving works
- [ ] Read receipts work
- [ ] Typing indicators work
- [ ] Online/offline status works
- [ ] Profile picture loading works
- [ ] Dark mode works
- [ ] Bottom navigation works
- [ ] All calls types work (voice/video)
- [ ] All previous themes still available

---

## 🐛 Known Issues & Workarounds

### Issue 1: Controls visible for 1 frame before hiding
**Status**: Minor (cosmetic)
**Workaround**: Not needed, expected behavior

### Issue 2: Rapid theme switching
**Status**: None known
**Testing**: Rapid theme changes work smoothly

---

## ✅ Sign-Off

**Tester Name**: [Your Name]  
**Test Date**: [Date]  
**Build Version**: Chatify 2.0  
**Overall Status**: [PASS/FAIL]  

**Notes**:
[Add any observations or issues found]

---

## 🚀 Deployment Readiness

Before deploying, verify:
- [ ] All tests passed
- [ ] No breaking changes
- [ ] Backend compatibility confirmed
- [ ] No security issues
- [ ] Performance acceptable
- [ ] Ready for production release
