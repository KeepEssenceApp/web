# web#572: pictures

设置 › 设备: the rename field of a signed-in device's row and of a key, with a name that has a tab in it
(`我的<TAB>手机` / `my<TAB>phone`, put in as one input, as a paste does). Against the repo's fake core, with the
request to rename answered as the real core v1.37.3 answers such a name (400 with its sentence): the fake takes any
name. Names and keys are made up. `before-*`: main at 4955d04. `after-*`: the branch `fix/rename-control-chars-572`.
Phone 390×844, desktop 1440×900; light and dark.

- `1-device-row-name-with-a-tab`: Save pressed on a device row's name with a tab in it.
- `2-key-name-with-a-tab`: the same on a key's name.
- `3-key-typed-again-and-saved`: after that, the key's name typed again without the tab and saved.
