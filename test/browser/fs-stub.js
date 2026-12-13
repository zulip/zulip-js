module.exports = {
  promises: {
    readFile() {
      return Promise.reject(
        new Error(
          'fs.promises.readFile is not supported in browser environments',
        ),
      );
    },
  },
};
