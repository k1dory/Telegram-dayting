# Telegram Dating Bot - Project Summary

## Overview
Telegram bot for anonymous profile rating. Users create profiles with photos, rate each other from 1-10, and can see who rated them.

## Server
- **IP:** 31.172.74.72
- **User:** root
- **Path:** /root/dating-bot
- **Service:** `systemctl restart dating-bot.service`
- **Important:** Always use `NODE_OPTIONS='--dns-result-order=ipv4first'` due to IPv6 issues

## Key Files

### Main Bot
- `index.js` - Main bot entry, commands, admin panel, moderation handlers
- `database.js` - SQLite database manager with scoring algorithm
- `.env` - BOT_TOKEN and ADMIN_IDS

### Scenes (in /scenes folder)
- `registration.js` - User registration wizard (name, gender, photo, preference)
- `menu.js` - Main menu, "who rated me" with photos/navigation
- `profile.js` - View/edit profile, subscription check on entry
- `profileView.js` - Rate profiles, complaints to moderation group

## Database Tables
- `users` - user_id, name, gender, photo_file_id, video_file_id, preference, is_active, average_rating, total_ratings_given, total_ratings_received, last_activity
- `ratings` - from_user_id, to_user_id, rating, created_at
- `complaints` - from_user_id, to_user_id, created_at
- `moderation_queue` - for new profile approval
- `settings` - key-value store (channel_link, channel_username)

## Scoring Algorithm (getRandomUser in database.js)
```
Score = 0.55 * exposure + 0.30 * activation_bonus + 0.15 * activity + 0.15 * freshness + 0.10 * rating + 0.05 * random
```
- **exposure:** 1/(1 + total_ratings_received/5) - less shown = higher priority
- **activation_bonus:** 1.0 if user gave 10+ ratings, else ratings_given/10
- **activity:** days since last_activity (max 7 days decay)
- **freshness:** days since registration (max 3 days decay)
- **rating:** average_rating/10
- **random:** deterministic pseudo-random based on user_id

**Sum = 1.30 intentionally** - activation_bonus is +30% ON TOP

## Key Features

### Profile Activation
- Users must give 10 ratings before their profile becomes visible to others
- `getRatingsUntilActivation(userId)` returns remaining count

### Anti-Cheat
- `checkSuspiciousRatings(userId, count)` - detects same ratings in a row
- Warns user if detected

### Subscription Check
- Checked when entering Profile scene
- Uses `getChatMember` API to verify channel subscription
- Channel configured via admin panel (/admin -> Change channel)

### Moderation Group
- **Group ID:** -1003626454458 (defined in profileView.js and index.js)
- Complaints sent with photo + user info + action buttons
- Buttons: Ban, Ignore, View full profile
- Bot must be admin in the group

### Admin Commands
- `/admin` - Admin panel with stats
- `/adduser` - Add fake profiles (send photo with caption "m" or "f")
- `/stopadduser` - Exit add user mode

## Deployment Commands
```bash
# Upload files
scp -o StrictHostKeyChecking=no file.js root@31.172.74.72:/root/dating-bot/

# Upload scene
scp -o StrictHostKeyChecking=no scenes/file.js root@31.172.74.72:/root/dating-bot/scenes/

# Restart service
ssh root@31.172.74.72 "systemctl restart dating-bot.service"

# Check status
ssh root@31.172.74.72 "systemctl status dating-bot.service"

# View logs
ssh root@31.172.74.72 "journalctl -u dating-bot.service -f"
```

## Database Consistency Scripts
- `check_consistency.js` - Verify counters match actual ratings
- `fix_consistency.js` - Recalculate all counters from ratings table

## Recent Changes (Dec 2024)
1. Moved subscription check from "who rated me" to Profile entry
2. "Who rated me" now shows username, rating, and photo with navigation
3. Updated scoring formula with activation_bonus and freshness
4. Added moderation group notifications for complaints
5. Fixed database consistency issues

## Common Issues
- **IPv6 errors:** Use NODE_OPTIONS='--dns-result-order=ipv4first'
- **Database inconsistency:** Run fix_consistency.js
- **Bot not responding:** Check systemctl status, restart service
