# web#571: pictures

Revoking a key on 设置 › 设备, against the repo's fake core. Key names and keys are made up.
`before-*`: main at ba0f007. `after-*`: the branch `fix/revoke-key-checking-571`.
Phone 390×844, desktop 1440×900; light and dark.

- `1-first-ten-seconds`: 5 s after "撤掉" was pressed, the request held (after only: unchanged).
- `2-list-being-read`: 11 s after; the request was taken back and the list of keys is being read.
- `3-check-again-pressed`: "再看一次" pressed, the list being read.
- `4-gateway-404-key-was-revoked`: the answer was a gateway's HTML 404; the core had revoked the key.
- `5-gateway-404-key-still-there`: the same answer; the key is still in the list.
- `6-gateway-404-list-unreadable`: the same answer; the list cannot be read.
