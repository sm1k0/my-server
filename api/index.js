const express = require("express");
const multer = require("multer");
const path = require("path");
const { google } = require("googleapis");
const fs = require("fs");
const { auth, db } = require("../firebase");
const cors = require("cors");
const axios = require("axios");

const app = express();
app.use(cors({ origin: "*" }));

// Настройки загрузки файлов
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = process.env.UPLOAD_DIR || '/data/uploads';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});
const upload = multer({ storage: storage });

// Настройки Google Drive API
const credentials = require("../social-451609-5369ba163d9b.json");
const authClient = new google.auth.GoogleAuth({
  credentials: credentials,
  scopes: ["https://www.googleapis.com/auth/drive"],
});
const drive = google.drive({ version: "v3", auth: authClient });

// Функция создания папки на Google Drive
const createFolder = async (folderName, parentId = null) => {
  try {
    const fileMetadata = {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : [],
    };
    const folder = await drive.files.create({
      resource: fileMetadata,
      fields: "id",
    });
    return folder.data.id;
  } catch (err) {
    throw new Error(`Ошибка при создании папки: ${err.message}`);
  }
};

// Функция загрузки файла на Google Drive и получения метаданных
const uploadFile = async (folderId, filePath, mimeType) => {
  try {
    const fileMetadata = {
      name: path.basename(filePath),
      parents: [folderId],
    };
    const media = {
      mimeType: mimeType,
      body: fs.createReadStream(filePath),
    };
    const file = await drive.files.create({
      resource: fileMetadata,
      media: media,
      fields: "id, name, mimeType, webViewLink, webContentLink",
    });
    const fileId = file.data.id;

    await drive.permissions.create({
      fileId: fileId,
      requestBody: {
        role: "reader",
        type: "anyone",
      },
    });

    await new Promise((resolve) => setTimeout(resolve, 2000));

    try {
      fs.unlinkSync(filePath);
      console.log(`Локальный файл удален: ${filePath}`);
    } catch (err) {
      console.error(`Ошибка при удалении локального файла ${filePath}:`, err.message);
    }

    return {
      fileId: file.data.id,
      name: file.data.name,
      mimeType: file.data.mimeType,
      webViewLink: file.data.webViewLink,
      webContentLink: file.data.webContentLink,
    };
  } catch (err) {
    throw new Error(`Ошибка при загрузке файла: ${err.message}`);
  }
};

// Маршрут для проксирования изображений с Google Drive
app.get("/proxy-media/:fileId", async (req, res) => {
  const fileId = req.params.fileId;
  const googleDriveUrl = `https://drive.google.com/uc?id=${fileId}&export=download`;

  try {
    const response = await axios.get(googleDriveUrl, { responseType: "stream" });
    res.set("Content-Type", response.headers["content-type"]);
    response.data.pipe(res);
  } catch (error) {
    console.error("Ошибка при проксировании изображения:", error.message);
    res.status(500).send("Ошибка загрузки изображения");
  }
});

// Маршруты для загрузки файлов
app.post("/upload-post-image", upload.single("postImage"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Нет файла для загрузки" });
    const token = req.headers.authorization?.split("Bearer ")[1];
    if (!token) return res.status(401).json({ error: "Пользователь не авторизован" });

    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const userFolderId = await createFolder(userId);
    const mediaFolderId = await createFolder("media", userFolderId);

    const fileData = await uploadFile(mediaFolderId, req.file.path, "image/jpeg");

    console.log("Изображение поста загружено:", fileData);
    res.json({ success: true, fileLink: `/proxy-media/${fileData.fileId}` });
  } catch (err) {
    console.error("Ошибка при загрузке файла:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/upload-avatar", upload.single("avatar"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Нет файла для загрузки" });
    const token = req.headers.authorization?.split("Bearer ")[1];
    if (!token) return res.status(401).json({ error: "Пользователь не авторизован" });

    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const userFolderId = await createFolder(userId);
    const mediaFolderId = await createFolder("media", userFolderId);

    const fileData = await uploadFile(mediaFolderId, req.file.path, "image/jpeg");

    console.log("Аватар загружен:", fileData);

    const userRef = db.collection("users").doc(userId);
    await userRef.update({ avatar: `/proxy-media/${fileData.fileId}` });

    res.json({ success: true, fileLink: `/proxy-media/${fileData.fileId}` });
  } catch (err) {
    console.error("Ошибка при загрузке файла:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/upload-chat-image", upload.single("chatImage"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Нет файла для загрузки" });
    const token = req.headers.authorization?.split("Bearer ")[1];
    if (!token) return res.status(401).json({ error: "Пользователь не авторизован" });

    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const userFolderId = await createFolder(userId);
    const mediaFolderId = await createFolder("media", userFolderId);

    const fileData = await uploadFile(mediaFolderId, req.file.path, "image/jpeg");

    console.log("Изображение для чата загружено:", fileData);
    res.json({ success: true, fileLink: `/proxy-media/${fileData.fileId}` });
  } catch (err) {
    console.error("Ошибка при загрузке изображения для чата:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/upload-chat-video", upload.single("chatVideo"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Нет файла для загрузки" });
    const token = req.headers.authorization?.split("Bearer ")[1];
    if (!token) return res.status(401).json({ error: "Пользователь не авторизован" });

    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const userFolderId = await createFolder(userId);
    const mediaFolderId = await createFolder("media", userFolderId);

    const fileData = await uploadFile(mediaFolderId, req.file.path, "video/mp4");

    console.log("Видео для чата загружено:", fileData);
    res.json({ success: true, fileLink: `/proxy-media/${fileData.fileId}` });
  } catch (err) {
    console.error("Ошибка при загрузке видео для чата:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/upload-chat-voice", upload.single("chatVoice"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Нет файла для загрузки" });
    const token = req.headers.authorization?.split("Bearer ")[1];
    if (!token) return res.status(401).json({ error: "Пользователь не авторизован" });

    const decodedToken = await auth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const userFolderId = await createFolder(userId);
    const mediaFolderId = await createFolder("media", userFolderId);

    const fileData = await uploadFile(mediaFolderId, req.file.path, "audio/mp3");

    console.log("Голосовое сообщение для чата загружено:", fileData);
    res.json({ success: true, fileLink: `/proxy-media/${fileData.fileId}` });
  } catch (err) {
    console.error("Ошибка при загрузке голосового сообщения для чата:", err);
    res.status(500).json({ error: err.message });
  }
});

// Запуск сервера
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

module.exports = app;