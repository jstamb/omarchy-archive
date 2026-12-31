// Dates track substantive edits to these pages. Import time, popularity and
// routine catalog polling are not page modification dates.
export const archiveNotes = {
  '/posts/simonschubert-omalauncher-android/': {
    heading: 'What runs on the phone?',
    intro: 'Simon Schubert’s Pixel demo combines an Android home screen with an optional Arch Linux ARM environment. A theme, including the wallpaper and app drawer, can run without that Linux environment.',
    steps: [
      'Check the phone first. The project lists a 64-bit ARM device running Android 10 or later.',
      'Start with the launcher alone. Tap the bottom bar and find an Android app you already use. A theme change should leave that app available.',
      'If you add the Linux environment, open a Linux window and check Android’s recent apps. The launcher gives it a separate card. This is how to tell a running Linux app from a themed shortcut.',
    ],
    limit: 'The project uses PRoot. The screenshot by itself tells you nothing about kernel access or whether a particular desktop tool will work on your phone.',
    source: 'https://github.com/SimonSchubert/omalauncher/releases/tag/v2.4.0',
    sourceLabel: 'Simon Schubert’s Omalauncher v2.4.0 release',
    docs: 'https://github.com/SimonSchubert/omalauncher#using-it',
    docsLabel: 'Launcher controls and requirements',
  },
  '/posts/seekinggradient-omarchy-ipad/': {
    heading: 'How to check whether the session follows you',
    intro: 'Seeking Gradient describes a tablet as a window onto an existing desktop. The distinction matters when you leave the desk. The host computer has to stay awake and reachable.',
    steps: [
      'On the host, open a scratch document with a distinctive line of text. Leave it open without saving anything private.',
      'Reconnect from the tablet using your existing remote desktop client. Look for that window and put the cursor in the middle of the line.',
      'Disconnect the client without signing out. Reconnect and check the cursor position. A fresh desktop can mean you opened a different session or display.',
    ],
    limit: 'The archived post does not identify the client or protocol. This check tests session continuity. It cannot establish a native iPadOS installation or support for a particular client.',
    source: 'https://x.com/seekinggradient/status/2097556836937576656',
    sourceLabel: 'Seeking Gradient’s original post',
    docs: '/plugins/kokd-remote-desktop/',
    docsLabel: 'An alternative for sharing an Omarchy display over RDP',
  },
  '/plugins/kokd-remote-desktop/': {
    heading: 'Which display will the other device see?',
    intro: 'Kostadin Kadiev’s Remote Desktop plugin controls a separate RDP server. The marketplace lists version 0.5.3 as a manual setup and specifies hypr-rdp 0.1.10 or later. The plugin does not include that server.',
    steps: [
      'Check the backend requirement in the project instructions before enabling the plugin. Open Remote Desktop in the bar and confirm that it detects the backend.',
      'Pick a monitor if the person at the desk needs to see the same window. Choose a virtual display for a separate workspace, including when there is no monitor attached.',
      'Use a trusted local network or an existing private VPN. Connect a second device, open a harmless test window and check which display shows it. Turn sharing off when finished.',
    ],
    limit: 'A virtual display can look empty even when the host has open windows. Check the selected display before troubleshooting the connection. Keep the service off the public internet.',
    source: 'https://plugins.omarchy.org/plugin.html?id=kokd.remote-desktop',
    sourceLabel: 'Marketplace prerequisites',
    docs: 'https://github.com/kostadinkadiev/omarchy-remote-desktop#choosing-a-display',
    docsLabel: 'Display choices and connection notes',
  },
  '/plugins/io-github-ilyazar-syncthing/': {
    heading: 'Check a folder before you share real files',
    intro: 'The marketplace calls this plugin Syncthing. Its maintainer, ilyaZar, publishes the panel as Syncshell. The marketplace lists 0.2.9, while the project also publishes a 0.3.1 release. Check which version you are using when comparing screens.',
    steps: [
      'Open the panel and check that the Syncthing service is running. A visible panel alone does not mean two devices have been paired.',
      'Confirm the other device’s ID, then share a new test folder with that device. Use a folder outside your existing synced folders and accept it on the receiving device.',
      'Create a small text file on the first device. Open it on the second and compare the contents. If the devices are connected but the file is missing, check folder sharing and whether syncing is paused.',
    ],
    limit: 'A deletion can propagate to your other devices. Keep an independent backup before adding an existing folder.',
    source: 'https://github.com/syncshell/syncshell/releases/tag/v0.3.1',
    sourceLabel: 'Syncshell v0.3.1 release',
    docs: 'https://docs.syncthing.net/intro/getting-started.html',
    docsLabel: 'Syncthing pairing and folder guide',
  },
} as const;

export type NotePath = keyof typeof archiveNotes;
export const reviewedOn = '2026-12-30';
export function noteFor(path: string) {
  return Object.hasOwn(archiveNotes, path) ? archiveNotes[path as NotePath] : undefined;
}
