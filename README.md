<div class="head" align="center">
  <h1>Wrapper offline</h1>
  <p><b>This project is not affiliated with or endorsed by GoAnimate inc. or their product Vyond. This is a decentralized open source software developed exclusively for archival purposes. It operates on a non-profit basis and does not accept any form of donations</b></p>
  <br/>
</div>

Wrapper offline is a software designed to provide readily obtainable, irrevocable access to GoAnimate's retired assets in the modern era    
It achieves this by replicating the original API and asset servers entirely on the computers of the users while providing a simplistic frontend to interact with them
This project is important for archival purposes, as the ability to use the legacy GoAnimate editor and themes would be far trickier without it

### Wrapper offline 2.1.1 - Polished edition
This version is a complete overhaul of the original 2.1.0 source code. Over 80+ critical bugs have been fixed, unnecessary dependencies removed, and the core packages swapped for maximum compatibility and portability
### Important note regarding the Linux x86 binary
If you have newer Linux distributions installed that dropped support for x86 libraries that release won't start on your computer
### Major architectural changes
- Sharp → FFmpeg migration: Replaced the binary-heavy Sharp with FFmpeg as that is a Wrapper offline dependency anyways. This enables 100% native Windows 7 support without needing VxKex or any kernel extensions
- Pure portability: Separated temp and userdata from %APPDATA%. All data now stays within the program’s resources folder, leaving ZERO footprint in your appdata folder
- Nodezip → fflate: Swapped the unreliable nodezip for fflate for stable ZIP compression and metadata handling
- Automated build process: Fully automated the build script that handles asset relocation, icon selection (ICO/PNG/ICNS) and multi-arch packaging in a single go
### Critical bugfixes (The fix list)
- The "No head" glitch with two female characters: Fixed the infamous Comedy world animation bug where the character's head would disappear or detach when selecting blow kiss, or make fun of animations
- Cache lock fixed: Fixed a bug where the scene would get stuck on "This character already has a voice" after creating a new scene
- Resource simplification: Eliminated the redundant `resources/resources` folder structure that bloated the original build
- Import fixes: Fully restored character and video import functionality by fixing broken path logic in the source code
- Microphone fix: Resolved issues with native microphone recording
- Ghost errors purged: Removed fake/misleading error messages that appeared during normal operation on the console
### Compatibility and performance
- Native x86 support: First-ever stable build for Windows x86 and Linux x86 architectures
- Flash 17 integration: Downgraded to Flash 17.0.0.169 from 32.0.0.371 in order to achieve better performance
- Dependency purge: Removed heavy and unnecessary tools to reduce package size and overhead
- FFprobe upgrade: Updated from 1.4.1 to ffprobe-static 3.0.1
### UI polish:
- Responsive settings panel with rounded corners, that look nice even on small screens
- Dark mode is now the default
- Removed the annoying flickering glitch of the sidebar
- Centered video titles, IDs, and dates
### UX
- Better TTS: Enhanced error handling for text-to-speech; removed non-functional voice engines
- Sentence casing: Replaced "Title Case" with the natural "Sentence case" across the UI and LVM
- Readable dates: New format: Day [st/nd/rd/th] of Month YYYY - HH:MM:SS
- Locked video player aspect ratio: Disabled window resizing for the player to prevent aspect ratio issues and maintain perfect rendering, because the video player resizing doesn't resize the Flash content inside to the maximum viewport
### Why choose THIS version?
This version is built for longevity and stability. It runs on Windows 7 natively, consumes fewer resources, and fixes the most annoying bugs that occured in the previous Wrapper offline versions

Contains new features like importing custom fonts, stock theme backdrop search, fixes character search in admin mode, Windows Defender doesn't pop the annoying window up upon launching due to binding the server to localhost so it doesn't listen on all network interfaces

Effect preview on stage functionality is restored, memory leak issues have been patched, horizontal timeline scrollbar behaves logically, there are no issues in the backend nor the frontend

### Downloads / Installation
To install Wrapper offline, you need to download it through the [releases page](https://github.com/GTAManRCRX/wrapper-offline-polished/releases/tag/2.1.1)

### Updates and support
For support, the first thing you should do is to [read through the Wrapper offline wiki](https://github.com/wrapper-offline/wrapper-offline/wiki) as it most likely has what you want to know

### Building and testing
To run Wrapper offline with a development server, first run this command
```
npm install --legacy-peer-deps
```
Then create a build
```
npm run build
```
Extract the Flex SDK and the appropriate JRE binaries for your system architecture (for example jre-windows-x64.zip if you are on 64-bit Windows)
```
unzip resources/flex.zip -d resources/
unzip resources/jre-<os>-<arch>.zip -d resources/jre/<os>/
```
And now you can run the development server with
```
npm run dev
```
### Packaging
To build a full copy of Wrapper offline
```
npm run package
```
### License
Most of this project is free/libre software under the MIT license. You have the freedom to run, change, and share this as much as you want

FFmpeg is under the GNU GPLv2 license, which grants similar rights, but has some differences from MIT. Flash player (`resources/extensions`) and GoAnimate's original assets (`resources/static`) are proprietary and do not grant you these rights, but if they did, this project wouldn't need to exist

This project uses Flex SDK 4.6, distributed under the Mozilla Public License (MPL) 1.1, and JRE 8u514b01 (Eclipse Temurin, with x86 builds by Azul Zulu), distributed under GPLv2+CE

meSpeak falls under he GNU GPLv3 license

### Credits
| Contributor | Contribution |
| --------- | ------- |
| Benson | The original developer of Wrapper offline |
| DanielBitten | Upgraded TTS endpoints and voices |
| It'sJay | Saving every asset |
| MegaT | Eradicating the timebomb issue |
| Octanuary | The main developer. Rewriting the source code in Vue and TypeScript |
| VisualPlugin | The developer of GoAnimate wrapper |
| [Vyond](https://www.vyond.com) | The creators of GoAnimate |
| [Whispery](https://www.youtube.com/channel/UCVgwK9guSmcb3GkYLBzAbgA) | Fixing issues with the movie database |


[Whispery's Discord page](https://discord.com/users/1440498123997843607)

No members of the original GA wrapper team are officially working on Wrapper offline, even if they have contributed. Some members of the original team have asked to not be given credit, and they have been removed
