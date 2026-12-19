// The songs of the folder as the console sees them. The account's own list can leave out a song that the folder's link
// does show: one whose key MEGA gives in a form that vendor/megajs does not open, or listed ahead of its folder.

// Takes from the folder's link what the account's list lacks.
export async function fillFromLink(File, storage, folder, link) {
  const shared = File.fromURL(link);
  await shared.loadAttributes();
  for (const song of shared.children) {
    const own = storage.files[song.downloadId?.[1]];  // [the link's, the song's]
    // Not in the account: the link's list was an old one. In another folder: the player moved it (or deleted it).
    if (!own || song.directory || !song.name || (own.parent && own.parent !== folder)) continue;
    if (!own.name) Object.assign(own, { name: song.name, key: song.key, attributes: song.attributes, size: song.size });
    own.parent = folder;
    if (!folder.children.includes(own)) folder.children.push(own);
  }
}

export const unreadable = (folder) => folder.children.filter((f) => !f.directory && !f.name).length;
