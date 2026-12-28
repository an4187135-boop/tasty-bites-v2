"use strict";

/**
 * Fine Dine — Firebase & App Configuration
 * Edit only this file if you change Firebase project credentials, tables, or defaults.
 */
const FINE_DINE_CONFIG = {
  brandName: "Fine Dine",
  brandTagline: "Curated Dining • Instant Table Ordering",
  publicUrl: "https://an4187135-boop.github.io/tasty-bites-v2/",
  ownerUid: "u49y6LQY1kaj9JpYhtLVHPkM2Wz1",
  tables: ["S1", "S2", "S3", "S4", "S5", "S6", "S7"],
  gstRate: 0.05,
  loyaltyTarget: 6,
  loyaltyReward: "Filter Coffee",
  defaultPins: {
    owner: "1234",
    kitchen: "2222",
    waiter: "3333"
  },
  defaultGeofence: {
    enabled: true,
    lat: 12.448861,
    lng: 75.940958,
    address: "Government Engineering College, Madapatna, Mysuru - Madikeri Road, Kushalnagar, Karnataka 571234",
    radiusKm: 3,
    allowTakeawayOutside: false
  },
  firebase: {
    apiKey: "AIzaSyAHzkeGXCEkgPw2DVrWAlNXiRk45EKakN4",
    authDomain: "tableorder-98703.firebaseapp.com",
    databaseURL: "https://tableorder-98703-default-rtdb.firebaseio.com",
    projectId: "tableorder-98703",
    storageBucket: "tableorder-98703.firebasestorage.app",
    messagingSenderId: "782102319685",
    appId: "1:782102319685:web:6b8443e027fbe023bd092c"
  }
};

/**
 * Initializes a named Firebase app instance so Customer and Admin tabs
 * never overwrite each other's authentication session in the same browser.
 */
function initFineDineFirebase(appName) {
  if (typeof firebase === "undefined") {
    return { app: null, auth: null, db: null };
  }
  const existing = firebase.apps.find((a) => a.name === appName);
  const app = existing || firebase.initializeApp(FINE_DINE_CONFIG.firebase, appName);
  return {
    app: app,
    auth: app.auth(),
    db: app.database()
  };
}
