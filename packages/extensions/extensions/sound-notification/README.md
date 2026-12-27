# Sound Notification

Plays sound notifications when an agent finishes a prompt or asks a question, using bundled [og-packs](https://github.com/PeonPing/og-packs) sound packs or custom audio files.

## What It Does

- **Agent finished notification**: Plays a configured sound when `onPromptFinished` fires.
- **Question asked notification**: Plays a configured sound when `onQuestionAsked` fires.
- **Sound packs & custom audio**: Choose from bundled sound packs (downloaded and cached on demand) or upload your own audio file in the extension settings.

## Configuration

Open **Settings → Extensions → Sound Notification** to pick a pack and sound (or upload a custom audio file) separately for **Agent Finished** and **Question Asked** events.
