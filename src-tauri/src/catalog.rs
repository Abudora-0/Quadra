//! Every pack Quadra can download, pinned to one version and its publisher's checksum.

pub struct Part {
    /// Tried in order
    pub urls: &'static [&'static str],
    /// SHA-256 or SHA-512, in hex
    pub checksum: &'static str,
    pub bytes: u64,
    /// Folder inside the pack that this archive fills, empty for the pack itself
    pub into: &'static str,
    /// The archive wraps everything in one top folder, which is dropped
    pub strip: bool,
    /// Unpack just these files, named below the top folder. Empty means all of it.
    pub only: &'static [&'static str],
}

pub struct Pack {
    pub id: &'static str,
    pub version: &'static str,
    /// The file that proves the pack is there, and the one Run starts
    pub exe: &'static str,
    pub parts: &'static [Part],
}

impl Pack {
    pub fn download_bytes(&self) -> u64 {
        self.parts.iter().map(|part| part.bytes).sum()
    }
}

pub const PACKS: [Pack; 9] = [
    Pack {
        id: "python",
        version: "3.14.11",
        exe: "python.exe",
        parts: &[
            Part {
                urls: &[
                    "https://www.python.org/ftp/python/3.14.11/python-3.14.11-amd64.zip",
                ],
                checksum: "3cc72b5a42e613a1927f9fcf8c595760164fb488ec86db37bda4d6c6f0e75d6e",
                bytes: 33_331_552,
                into: "",
                strip: false,
                only: &[],
            },
        ],
    },
    Pack {
        id: "gcc",
        version: "13.3.0",
        exe: "bin/gcc.exe",
        parts: &[
            Part {
                urls: &[
                    "https://github.com/brechtsanders/winlibs_mingw/releases/download/13.3.0posix-11.0.1-ucrt-r1/winlibs-x86_64-posix-seh-gcc-13.3.0-mingw-w64ucrt-11.0.1-r1.7z",
                ],
                checksum: "d3c12f0ab868e4cbb98d2325a2da547b4c1b3c8df3e4950980b8fbe41e74841b",
                bytes: 99_383_684,
                into: "",
                strip: true,
                only: &[],
            },
        ],
    },
    Pack {
        id: "dotnet",
        version: "10.0.405",
        exe: "dotnet.exe",
        parts: &[
            Part {
                urls: &[
                    "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-win-x64.zip",
                ],
                checksum: "0f6f74b00a3a610520f722ae54ef00fdd5039df797eae23f42ed705a0d7d156759ca4aedbf888f5039d60d75e9a547e330e03e3f73a567a06c519fb09237c282",
                bytes: 303_609_984,
                into: "",
                strip: false,
                only: &[],
            },
        ],
    },
    Pack {
        id: "jdk",
        version: "21.0.13",
        exe: "bin/javac.exe",
        parts: &[
            Part {
                urls: &[
                    "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13.1_2.zip",
                ],
                checksum: "bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2",
                bytes: 205_447_663,
                into: "",
                strip: true,
                only: &[],
            },
        ],
    },
    Pack {
        id: "node",
        version: "26.15.0",
        exe: "node.exe",
        parts: &[
            Part {
                urls: &[
                    "https://nodejs.org/dist/v26.15.0/node-v26.15.0-win-x64.zip",
                ],
                checksum: "879421a4c4fc4c77a55c8e12ac1e1dadb3c4d4a52292d89d86a853468ba97f53",
                bytes: 41_178_511,
                into: "",
                strip: true,
                only: &[],
            },
        ],
    },
    Pack {
        id: "typescript",
        version: "7.0.2",
        exe: "tsc/lib/tsc.exe",
        parts: &[
            Part {
                urls: &[
                    "https://registry.npmjs.org/@typescript/typescript-win32-x64/-/typescript-win32-x64-7.0.2.tgz",
                ],
                checksum: "d014371e40071e528b4a9d6a46f7f7494846a46b03ba107f8e0170ef982ecaa6f126a11a4b40b0fd514ef22da71e094953340246d30c47f20100a137113302e2",
                bytes: 9_776_626,
                into: "tsc",
                strip: true,
                only: &[],
            },
            Part {
                urls: &[
                    "https://registry.npmjs.org/@types/node/-/node-26.6.12.tgz",
                ],
                checksum: "87aeacd1e04e5377edd74887e38e6fcf9c6420dafba714ada98530aca0ec4cf952157f1ca6bf7936f3cbefffc45d1652587012e65850329fac4563b96b7b5e5e",
                bytes: 480_435,
                into: "node_modules/@types/node",
                strip: true,
                only: &[],
            },
            Part {
                urls: &[
                    "https://registry.npmjs.org/undici-types/-/undici-types-8.9.0.tgz",
                ],
                checksum: "2930f2453617f2c5a629702290f1c74b273adc244f11331cb728ca16ea5c0ba3812d74f7c6c3747bd685ee6fa6217bad156a545ee79db68c06ee22cece9d2442",
                bytes: 29_764,
                into: "node_modules/undici-types",
                strip: true,
                only: &[],
            },
        ],
    },
    Pack {
        id: "php",
        version: "8.3.37",
        exe: "php.exe",
        parts: &[
            Part {
                urls: &[
                    "https://windows.php.net/downloads/releases/php-8.3.37-nts-Win32-vs16-x64.zip",
                    "https://windows.php.net/downloads/releases/archives/php-8.3.37-nts-Win32-vs16-x64.zip",
                ],
                checksum: "38808a798485e1c0938dfcce7e942131415fc6c7834f83a5a85a4c4edb5539d6",
                bytes: 34_185_054,
                into: "",
                strip: false,
                only: &[],
            },
        ],
    },
    Pack {
        id: "mariadb",
        version: "11.8.10",
        exe: "bin/mariadbd.exe",
        parts: &[
            Part {
                urls: &["https://archive.mariadb.org/mariadb-11.8.10/winx64-packages/mariadb-11.8.10-winx64.zip"],
                checksum: "05d04b46763ea3dc9111bfc82dc061e0a158c682a73d31ba34b13f2653c88d17",
                bytes: 99_027_722,
                into: "",
                strip: true,
                only: &[],
            },
        ],
    },
    Pack {
        id: "mongodb",
        version: "8.0.40",
        exe: "bin/mongod.exe",
        parts: &[
            // The server's zip also holds 2 GB of debug symbols, which are left packed
            Part {
                urls: &["https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.40.zip"],
                checksum: "24f564e8287ffde78bf7504452ca077f81e3f9f80412fac52b278691da9b2720",
                bytes: 810_141_519,
                into: "",
                strip: true,
                only: &["bin/mongod.exe", "LICENSE-Community.txt", "THIRD-PARTY-NOTICES"],
            },
            // MongoDB's own shell, which runs what is typed in the query box
            Part {
                urls: &["https://downloads.mongodb.com/compass/mongosh-2.14.4-win32-x64.zip"],
                checksum: "9b7123c2992a289632d0f15ad4d2c16dc71d2208a86e953d17afde5eb85fd7bf",
                bytes: 63_613_199,
                into: "shell",
                strip: true,
                only: &["bin/mongosh.exe", "LICENSE-mongosh", "THIRD_PARTY_NOTICES"],
            },
        ],
    },
];
