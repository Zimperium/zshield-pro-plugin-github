function selectSingleFile(files, pattern, maxFiles) {
  if (files.length === 0) {
    throw new Error(`No files found matching pattern: ${pattern}`);
  }
  if (files.length > maxFiles) {
    throw new Error(`Pattern matched ${files.length} files, exceeds max ${maxFiles}. Narrow the pattern.`);
  }
  if (files.length !== 1) {
    throw new Error(`app_file must resolve to exactly 1 file for zShield Pro. Matched: ${files.join(', ')}`);
  }
  return files[0];
}

function createRuntimeFileResolver({ glob, maxFiles }) {
  return async function resolveAppFile(pattern) {
    const files = await glob.glob(pattern);
    return selectSingleFile(files, pattern, maxFiles);
  };
}

module.exports = {
  createRuntimeFileResolver,
  selectSingleFile
};
