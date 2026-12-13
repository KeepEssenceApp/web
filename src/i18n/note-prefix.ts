// The words an assistant puts before the title of a deep-dive note, in either language, with the colon after them.
// A note's card shows the title without them (`notes-list.ts`, web#281).
export const NOTE_TITLE_PREFIX = /^(?:深挖笔记|deep[- ]dive notes?)\s*[:：]\s*/i;
