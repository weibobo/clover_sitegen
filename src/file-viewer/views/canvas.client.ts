// __esModule
true

// getFile
function getFile() {
  if (currentFile) {
    return currentFile;
  }

  throw new Error("Unable to access Marko File outside of a compilation");
}

// getFileInternal
function getFileInternal() {
  return currentFile;
}

// getProgram
function getProgram() {
  if (currentFile) {
    return currentFile.path;
  }

  throw new Error("Unable to access Marko Program outside of a compilation");
}

// setFileInternal
function setFileInternal(file) {
  return currentFile = file;
}
