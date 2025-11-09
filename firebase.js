const admin = require("firebase-admin");

const serviceAccount = require("./social-58463-firebase-adminsdk-fbsvc-8f0be5be2e.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();
const auth = admin.auth();

module.exports = { auth, db };