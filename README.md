<div align=center>
	<img src=".README/header.png" />
</div>

# Consoplamanger playlist viewer
**Consoplamanger** is a playlist viewer for the audio player [foobar2000](https://www.foobar2000.org) that works through the JSplitter plugin. Consoplamanger is implemented as track tiles — special tiles where you can compactly place any information about a track.

Consoplamanger supports sorting, search (full or fast), multiple selection, track movement within playlists and drag'n'drop movement. Consoplamanger supports full customization — both in terms of the placement of graphical elements and color scheme. Two themes are included: dark and default(light).

> [!WARNING]
>*BETA RELEASE*

# Installation
The Consoplamanger installation is done through the JSplitter package manager. Short instructions:
1) Download and install [JSplitter](https://github.com/dima-lur/jsplitter). The 3.x.x branch is for 32-bit systems, the 4.x.x (or newer) branch is for 64-bit systems.
2) Download the zip archive from the releases page ⏩.
3) Customize the user interface layout to your liking.
4) Import the Consoplamanger archive into JSplitter.
5) In the sidebar settings, change the theme to the one you like.
5) Enjoy.

Note that the dark theme requires special fonts — [PT Sans](https://fonts.google.com/specimen/PT+Sans) and [BankGothic Lt BT](https://www.onlinewebfonts.com/package/BankGothic_Lt_BT).

# Usage
+ Click on the tile to select the track.
+ Click with shift or cntrl to select multiple tracks.
+ Clicking on a blank area will start the track selection area.
+ Start typing in the Consoplamanger window to trigger a quick search for the track titles.
+ Press Del on the keyboard to remove the selected tracks from the current playlist.
+ Click and drag the track icon to move the track to a new position. This also works when multiple tracks are selected.
+ Click and drag the track to reposition it.

The Consoplamanger control panel is on the left. There you can sort, search for tracks by patterns, and there are additional settings.

# Screenshots
![img01](.README/img01.png)

![img02](.README/img02.png)

![img03](.README/img03.png)

![img04](.README/img04.png)

![img05](.README/img05.png)

![img06](.README/img06.png)

![img07](.README/img07.png)


# Changelog
- **2.0.0**:\
The album art cache subsystem has been fixed to work with large playlists. Approximately up to 20 million tracks.\
The smooth scrolling has been fixed. Now it uses a damping spring mechanism.\
The ability to change the theme on the fly (the script will be restarted) has been added.

- **1.0.0**:\
Release.

# Credits
- foobar2000 - [Piotr Pawłowski](https://www.foobar2000.org)
- JSplitter - [dima-lur](https://github.com/dima-lur)
- Bugs search and test - [regor](https://github.com/regorxxx)

# Support

If you’d like to support me, you can find the details on my main GitHub page.
