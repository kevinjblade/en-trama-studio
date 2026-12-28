// Level 9 saves 2 MB more, but then the installer needs 256 MB of memory to unpack instead of 32.
exports.default = async () => {
  process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= "5";
};
