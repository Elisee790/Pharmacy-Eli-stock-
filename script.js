var firebaseConfig = {
  apiKey: "AIzaSyBxKhAyZ47p23K1LgC60Elods6VcvxPhdk",
  authDomain: "pharmastock-5ca52.firebaseapp.com",
  projectId: "pharmastock-5ca52",
  storageBucket: "pharmastock-5ca52.firebasestorage.app",
  messagingSenderId: "840319826243",
  appId: "1:840319826243:web:436d2c68afff799ade57f6"
};

var drugs = [];
var barcodes = {};
var catalog = [];
var scanner = null;
var auth = null;
var db = null;
var currentUser = null;
var authChecked = false;
var isPharmacist = false;
var statusList = ["Received", "Under review", "Need more information", "Ready", "Cannot fill"];

function esc(text) {
  var div = document.createElement("div");
  div.textContent = (text === null || text === undefined) ? "" : String(text);
  return div.innerHTML;
}

function showAuthScreen(which) {
  document.getElementById("authScreen").style.display = "block";
  document.getElementById("appShell").style.display = "none";
  var boxes = ["loadingBox", "loginBox", "verifyBox"];
  for (var i = 0; i < boxes.length; i++) {
    document.getElementById(boxes[i]).style.display = (boxes[i] === which) ? "block" : "none";
  }
  window.scrollTo(0, 0);
}

function showApp() {
  document.getElementById("authScreen").style.display = "none";
  document.getElementById("appShell").style.display = "block";
  showPage("home");
  checkRole();
}

function checkRole() {
  isPharmacist = false;
  applyRole();
  db.collection("pharmacists").doc(currentUser.uid).get().then(function (doc) {
    isPharmacist = doc.exists;
  }).catch(function () {
    isPharmacist = false;
  }).then(function () {
    applyRole();
    loadStock();
    loadCatalog();
  });
}

function applyRole() {
  document.getElementById("stockMenu").style.display = isPharmacist ? "block" : "none";
  document.getElementById("inboxMenu").style.display = isPharmacist ? "block" : "none";
  document.getElementById("pharmacistHome").style.display = isPharmacist ? "block" : "none";
  document.getElementById("patientHome").style.display = isPharmacist ? "none" : "block";
  document.getElementById("accountStatus").innerHTML =
    "Logged in as <b>" + esc(currentUser.email) + "</b>" + (isPharmacist ? " (pharmacist)" : "") + ".";
}

function friendlyError(e) {
  var code = e.code || "";
  if (code === "auth/email-already-in-use") { return "This email already has an account. Tap Log in instead."; }
  if (code === "auth/weak-password") { return "The password is too short. Use at least 6 characters."; }
  if (code === "auth/invalid-email") { return "This email address is not valid."; }
  if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return "Wrong email or password.";
  }
  if (code === "auth/too-many-requests") { return "Too many tries. Please wait a few minutes and try again."; }
  if (code === "auth/network-request-failed") { return "No internet connection. Please try again."; }
  return e.message;
}

function loadStock() {
  if (!isPharmacist) {
    drugs = [];
    barcodes = {};
    showDrugs();
    return;
  }
  db.collection("shared").doc("stock").get().then(function (doc) {
    if (doc.exists) {
      var data = doc.data();
      drugs = data.drugs || [];
      barcodes = data.barcodes || {};
      showDrugs();
    } else {
      db.collection("users").doc(currentUser.uid).get().then(function (old) {
        if (old.exists) {
          drugs = old.data().drugs || [];
          barcodes = old.data().barcodes || {};
        }
        showDrugs();
        saveDrugs();
      });
    }
  }).catch(function (e) {
    alert("Could not load the stock: " + e.message);
  });
}

function buildCatalog() {
  var map = {};
  var today = new Date();
  for (var i = 0; i < drugs.length; i++) {
    var d = drugs[i];
    var key = String(d.name).trim().toLowerCase();
    if (!map[key]) {
      map[key] = { name: String(d.name).trim(), price: 0, rx: false, qty: 0 };
    }
    if (d.price) { map[key].price = Number(d.price); }
    if (d.rx) { map[key].rx = true; }
    if (new Date(d.expiry) >= today) { map[key].qty += Number(d.quantity) || 0; }
  }
  var items = [];
  for (var k in map) {
    if (map[k].qty > 0) {
      items.push({
        name: map[k].name,
        price: map[k].price,
        rx: map[k].rx,
        status: map[k].qty <= 5 ? "Low stock" : "Available"
      });
    }
  }
  items.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return items;
}

function saveDrugs() {
  if (!isPharmacist || !db) { return; }
  db.collection("shared").doc("stock").set({
    drugs: drugs,
    barcodes: barcodes
  }).then(function () {
    return db.collection("shared").doc("catalog").set({
      items: buildCatalog(),
      updatedAt: Date.now()
    });
  }).catch(function (e) {
    alert("Could not save online: " + e.message);
  });
}

function loadCatalog() {
  db.collection("shared").doc("catalog").get().then(function (doc) {
    catalog = doc.exists ? (doc.data().items || []) : [];
    showCatalog();
  }).catch(function () {
    showCatalog();
  });
}

function showCatalog() {
  var box = document.getElementById("catalogList");
  var text = document.getElementById("catalogSearch").value.toLowerCase();
  var html = "";
  for (var i = 0; i < catalog.length; i++) {
    var c = catalog[i];
    if (c.name.toLowerCase().indexOf(text) === -1) { continue; }
    html += "<div class='order'><b>" + esc(c.name) + "</b> <span class='small'>" + esc(c.status) + "</span><br>" +
      (c.price ? esc(c.price) + " RWF" : "Ask the pharmacist for the price") +
      (c.rx ? "<br><b>Prescription required</b>" : "") + "</div>";
  }
  box.innerHTML = html || "<p>No medicines to show yet.</p>";
}

function signUp() {
  var email = document.getElementById("loginEmail").value;
  var password = document.getElementById("loginPassword").value;
  if (email === "" || password === "") {
    alert("Please enter your email and a password.");
    return;
  }
  auth.createUserWithEmailAndPassword(email, password).then(function (cred) {
    document.getElementById("loginPassword").value = "";
    return cred.user.sendEmailVerification();
  }).then(function () {
    alert("Account created. We sent a verification email. Please open it.");
  }).catch(function (e) {
    alert(friendlyError(e));
  });
}

function logIn() {
  var email = document.getElementById("loginEmail").value;
  var password = document.getElementById("loginPassword").value;
  if (email === "" || password === "") {
    alert("Please enter your email and password.");
    return;
  }
  auth.signInWithEmailAndPassword(email, password).then(function () {
    document.getElementById("loginPassword").value = "";
  }).catch(function (e) {
    alert(friendlyError(e));
  });
}

function checkVerified() {
  var user = auth.currentUser;
  if (!user) { return; }
  user.reload().then(function () {
    if (user.emailVerified) {
      return user.getIdToken(true).then(function () {
        currentUser = user;
        showApp();
      });
    } else {
      alert("Your email is not verified yet. Open the email we sent, tap the link, then try again.");
    }
  }).catch(function (e) {
    alert(friendlyError(e));
  });
}

function resendEmail() {
  var user = auth.currentUser;
  if (!user) { return; }
  user.sendEmailVerification().then(function () {
    alert("We sent the email again. Check your inbox and your Spam folder.");
  }).catch(function (e) {
    alert(friendlyError(e));
  });
}

function logOut() {
  auth.signOut();
}

function resetPassword() {
  var email = document.getElementById("loginEmail").value;
  if (email === "") {
    alert("Type your email in the Email box first.");
    return;
  }
  auth.sendPasswordResetEmail(email).then(function () {
    alert("We sent you an email to reset your password.");
  }).catch(function (e) {
    alert(friendlyError(e));
  });
}

if (typeof firebase === "undefined") {
  document.getElementById("loadingText").innerHTML = "Cannot connect. Please check your internet and refresh the page.";
} else {
  try {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    auth.onAuthStateChanged(function (user) {
      authChecked = true;
      currentUser = user;
      if (!user) {
        drugs = [];
        barcodes = {};
        isPharmacist = false;
        showAuthScreen("loginBox");
      } else if (!user.emailVerified) {
        document.getElementById("verifyEmail").innerHTML = user.email;
        showAuthScreen("verifyBox");
      } else {
        showApp();
      }
    });
  } catch (e) {
    document.getElementById("loadingText").innerHTML = "Could not start. Please refresh the page.";
  }

  setTimeout(function () {
    if (!authChecked && auth) {
      showAuthScreen("loginBox");
      document.getElementById("slowNote").style.display = "block";
    }
  }, 8000);
}

function toggleMenu() {
  var menu = document.getElementById("menu");
  var button = document.getElementById("menuButton");
  if (menu.className.indexOf("open") === -1) {
    menu.className = "open";
    button.innerHTML = "&#10005;";
  } else {
    menu.className = "";
    button.innerHTML = "&#9776;";
  }
}

function showPage(id) {
  if ((id === "stock" || id === "inbox") && !isPharmacist) { id = "home"; }

  var pages = document.querySelectorAll(".page");
  for (var i = 0; i < pages.length; i++) {
    pages[i].className = "page";
  }
  document.getElementById("page-" + id).className = "page active";

  var items = document.querySelectorAll("#menu button");
  for (var j = 0; j < items.length; j++) {
    if (items[j].getAttribute("data-page") === id) {
      items[j].className = "active";
    } else {
      items[j].className = "";
    }
  }

  document.getElementById("menu").className = "";
  document.getElementById("menuButton").innerHTML = "&#9776;";

  if (id !== "stock") { stopScan(); }
  if (id === "medicines") { loadCatalog(); }
  if (id === "orders") { loadMyOrders(); }
  if (id === "inbox") { loadInbox(); }
  window.scrollTo(0, 0);
}

function showTab(name) {
  document.getElementById("pane-add").className = "tabpane" + (name === "add" ? " active" : "");
  document.getElementById("pane-list").className = "tabpane" + (name === "list" ? " active" : "");
  document.getElementById("tab-add").className = (name === "add") ? "active" : "";
  document.getElementById("tab-list").className = (name === "list") ? "active" : "";
  if (name !== "add") { stopScan(); }
}

function openStock(name) {
  showPage("stock");
  showTab(name);
}

function readGS1(text) {
  var result = {};
  var GS = String.fromCharCode(29);
  text = text.replace(/^\]d2/, "");

  if (text.indexOf("(01)") === 0) {
    var re = /\((\d{2})\)([^(]*)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m[1] === "01") { result.gtin = m[2]; }
      if (m[1] === "17") { result.expiry = m[2]; }
      if (m[1] === "10") { result.batch = m[2]; }
    }
    return result;
  }

  if (text.length < 17 || text.indexOf("01") !== 0) {
    return result;
  }

  var i = 0;
  while (i < text.length) {
    var ai = text.substr(i, 2);
    if (ai === "01") {
      result.gtin = text.substr(i + 2, 14);
      i += 16;
    } else if (ai === "17") {
      result.expiry = text.substr(i + 2, 6);
      i += 8;
    } else if (ai === "11" || ai === "15") {
      i += 8;
    } else if (ai === "10" || ai === "21") {
      var end = text.indexOf(GS, i + 2);
      if (end === -1) { end = text.length; }
      if (ai === "10") { result.batch = text.substring(i + 2, end); }
      i = end + 1;
    } else {
      break;
    }
  }
  return result;
}

function expiryToDate(yymmdd) {
  if (!yymmdd || yymmdd.length !== 6) { return ""; }
  var year = 2000 + Number(yymmdd.substr(0, 2));
  var month = Number(yymmdd.substr(2, 2));
  var day = Number(yymmdd.substr(4, 2));
  if (day === 0) {
    day = new Date(year, month, 0).getDate();
  }
  var mm = month < 10 ? "0" + month : "" + month;
  var dd = day < 10 ? "0" + day : "" + day;
  return year + "-" + mm + "-" + dd;
}

function startScan() {
  if (scanner) { return; }
  scanner = new Html5Qrcode("reader", {
    formatsToSupport: [
      Html5QrcodeSupportedFormats.DATA_MATRIX,
      Html5QrcodeSupportedFormats.QR_CODE,
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.CODE_128
    ],
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false
  });
  scanner.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: 250, height: 250 } },
    function (text) {
      stopScan();
      var data = readGS1(text);

      if (data.gtin) {
        document.getElementById("barcode").value = data.gtin;
        if (data.batch) { document.getElementById("batch").value = data.batch; }
        if (data.expiry) { document.getElementById("expiry").value = expiryToDate(data.expiry); }
        if (barcodes[data.gtin]) {
          document.getElementById("name").value = barcodes[data.gtin];
        } else {
          alert("New drug. Please type its name.");
        }
      } else {
        document.getElementById("barcode").value = text;
        if (barcodes[text]) {
          document.getElementById("name").value = barcodes[text];
        } else {
          alert("New drug. Please type its name.");
        }
      }
    },
    function () {}
  ).catch(function (err) {
    alert("Camera problem: " + err);
    scanner = null;
  });
}

function stopScan() {
  if (scanner) {
    scanner.stop().then(function () {
      scanner.clear();
      scanner = null;
    }).catch(function () {
      scanner = null;
    });
  }
}

function resizeImage(file, done) {
  var img = new Image();
  img.onload = function () {
    var max = 1600;
    var scale = Math.min(1, max / Math.max(img.width, img.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(img.src);
    canvas.toBlob(function (blob) { done(blob); }, "image/jpeg", 0.9);
  };
  img.onerror = function () { done(file); };
  img.src = URL.createObjectURL(file);
}

function readPhoto(input) {
  var file = input.files[0];
  if (!file) { return; }

  var status = document.getElementById("photoStatus");
  document.getElementById("photoLines").innerHTML = "";

  if (typeof Tesseract === "undefined") {
    status.innerHTML = "The reading tool did not load. Check your internet and refresh the page.";
    return;
  }

  status.innerHTML = "Preparing the photo...";
  resizeImage(file, function (image) {
    Tesseract.recognize(image, "eng", {
      logger: function (m) {
        if (m.status === "recognizing text") {
          status.innerHTML = "Reading the photo... " + Math.round(m.progress * 100) + "%";
        }
      }
    }).then(function (result) {
      showPhotoResult(result.data.text);
      input.value = "";
    }).catch(function (e) {
      status.innerHTML = "Could not read the photo: " + e.message;
    });
  });
}

function showPhotoResult(text) {
  var status = document.getElementById("photoStatus");
  var box = document.getElementById("photoLines");
  var found = [];

  var batchMatch = text.match(/(?:batch|lot|b\.?\s?no\.?|bn)\s*[:.\-]?\s*([A-Z0-9\-\/]{3,20})/i);
  if (batchMatch) {
    document.getElementById("batch").value = batchMatch[1];
    found.push("batch");
  }

  var expMatch = text.match(/exp[a-z.]*\s*(?:date)?\s*[:.\-]?\s*(?:(\d{1,2})[\/\-. ])?(\d{1,2})[\/\-. ](\d{4}|\d{2})\b/i);
  if (expMatch) {
    var month = Number(expMatch[2]);
    var year = Number(expMatch[3]);
    if (year < 100) { year = year + 2000; }
    if (month >= 1 && month <= 12) {
      var day = expMatch[1] ? Number(expMatch[1]) : new Date(year, month, 0).getDate();
      var mm = month < 10 ? "0" + month : "" + month;
      var dd = day < 10 ? "0" + day : "" + day;
      document.getElementById("expiry").value = year + "-" + mm + "-" + dd;
      found.push("expiry date");
    }
  }

  var lines = text.split("\n");
  var shown = 0;
  for (var i = 0; i < lines.length && shown < 12; i++) {
    var line = lines[i].replace(/[|_~`^*=<>{}\[\]\\]/g, "").trim();
    if (line.length < 3) { continue; }
    var button = document.createElement("button");
    button.className = "grey";
    button.style.margin = "4px 4px 0 0";
    button.style.textAlign = "left";
    button.textContent = line;
    button.addEventListener("click", (function (value) {
      return function () { document.getElementById("name").value = value; };
    })(line));
    box.appendChild(button);
    shown++;
  }

  if (shown === 0) {
    status.innerHTML = "No text found. Try again with more light, closer to the box.";
  } else {
    var message = "Done. Tap the line that is the drug name.";
    if (found.length > 0) {
      message += " The app also filled: " + found.join(", ") + ". Please check it against the box.";
    }
    status.innerHTML = message;
  }
}

function addDrug() {
  var name = document.getElementById("name").value.trim();
  var barcode = document.getElementById("barcode").value;

  if (name === "" || document.getElementById("expiry").value === "") {
    alert("Please enter the drug name and expiry date.");
    return;
  }

  if (barcode !== "") {
    barcodes[barcode] = name;
  }

  drugs.push({
    name: name,
    batch: document.getElementById("batch").value,
    quantity: Number(document.getElementById("quantity").value),
    price: Number(document.getElementById("price").value) || 0,
    rx: document.getElementById("rx").checked,
    expiry: document.getElementById("expiry").value
  });
  saveDrugs();
  showDrugs();

  document.getElementById("barcode").value = "";
  document.getElementById("name").value = "";
  document.getElementById("batch").value = "";
  document.getElementById("quantity").value = "";
  document.getElementById("price").value = "";
  document.getElementById("expiry").value = "";
  document.getElementById("rx").checked = false;
  document.getElementById("photoStatus").innerHTML = "";
  document.getElementById("photoLines").innerHTML = "";

  alert("Drug added. You can see it in Your stock.");
}

function sellDrug(index) {
  if (drugs[index].quantity > 0) {
    drugs[index].quantity = drugs[index].quantity - 1;
  }
  saveDrugs();
  showDrugs();
}

function editPrice(index) {
  var value = prompt("Price in RWF for " + drugs[index].name + " (one box):", drugs[index].price || "");
  if (value === null) { return; }
  drugs[index].price = Number(value) || 0;
  saveDrugs();
  showDrugs();
}

function deleteDrug(index) {
  if (confirm("Delete this drug?")) {
    drugs.splice(index, 1);
    saveDrugs();
    showDrugs();
  }
}

function showDrugs() {
  drugs.sort(function (a, b) {
    return new Date(a.expiry) - new Date(b.expiry);
  });

  var searchText = document.getElementById("search").value.toLowerCase();
  var list = document.getElementById("stockList");
  list.innerHTML = "";

  var expiredCount = 0;
  var soonCount = 0;
  var lowCount = 0;

  for (var i = 0; i < drugs.length; i++) {
    var d = drugs[i];
    var daysLeft = Math.floor((new Date(d.expiry) - new Date()) / 86400000);

    var color = "#d4f5dd";
    if (daysLeft < 0) {
      color = "#ffcdd2";
      expiredCount++;
    } else if (daysLeft <= 30) {
      color = "#ffe0b2";
      soonCount++;
    }

    if (d.quantity <= 5) {
      lowCount++;
    }

    if (String(d.name).toLowerCase().indexOf(searchText) === -1) {
      continue;
    }

    var quantityText = d.quantity;
    if (d.quantity <= 5) {
      quantityText = d.quantity + " <b style='color:red'>LOW</b>";
    }

    var nameText = esc(d.name) + (d.rx ? " <span class='small'>(prescription)</span>" : "");
    var priceText = (d.price ? esc(d.price) + " " : "") + "<button class='sell' onclick='editPrice(" + i + ")'>Edit</button>";

    list.innerHTML +=
      "<tr style='background:" + color + "'><td>" + nameText + "</td><td>" +
      esc(d.batch) + "</td><td>" + quantityText + "</td><td>" + priceText + "</td><td>" +
      esc(d.expiry) + "</td><td>" + daysLeft + "</td><td><button class='sell' onclick='sellDrug(" + i +
      ")'>Sell 1</button></td><td><button class='delete' onclick='deleteDrug(" + i +
      ")'>Delete</button></td></tr>";
  }

  document.getElementById("expiredCount").innerHTML = expiredCount;
  document.getElementById("soonCount").innerHTML = soonCount;
  document.getElementById("lowCount").innerHTML = lowCount;
}

var slideIndex = 0;
setInterval(function () {
  var slides = document.querySelectorAll(".bg img");
  if (slides.length === 0) { return; }
  slides[slideIndex].className = "";
  slideIndex = (slideIndex + 1) % slides.length;
  slides[slideIndex].className = "show";
}, 5000);

function sendOrder() {
  var name = document.getElementById("ordName").value.trim();
  var phone = document.getElementById("ordPhone").value.trim();
  var medicines = document.getElementById("ordMedicines").value.trim();
  var allergies = document.getElementById("ordAllergies").value.trim();
  var other = document.getElementById("ordOther").value.trim();
  var delivery = document.getElementById("ordDelivery").value;

  if (name === "" || phone === "" || medicines === "") {
    alert("Please fill in your name, phone number, and the medicines.");
    return;
  }
  if (!document.getElementById("ordConsent").checked) {
    alert("Please tick the box to agree before sending.");
    return;
  }

  var now = Date.now();
  db.collection("orders").add({
    patientId: currentUser.uid,
    patientEmail: currentUser.email,
    name: name,
    phone: phone,
    medicines: medicines,
    allergies: allergies,
    otherMedicines: other,
    delivery: delivery,
    consent: true,
    status: "Received",
    pharmacistNote: "",
    createdAt: now,
    updatedAt: now
  }).then(function () {
    document.getElementById("ordName").value = "";
    document.getElementById("ordPhone").value = "";
    document.getElementById("ordMedicines").value = "";
    document.getElementById("ordAllergies").value = "";
    document.getElementById("ordOther").value = "";
    document.getElementById("ordConsent").checked = false;
    alert("Request sent. A pharmacist will review it.");
    loadMyOrders();
  }).catch(function (e) {
    alert("Could not send the request: " + e.message);
  });
}

function loadMyOrders() {
  var box = document.getElementById("myOrders");
  box.innerHTML = "<p>Loading...</p>";
  db.collection("orders").where("patientId", "==", currentUser.uid).get().then(function (snap) {
    var items = [];
    snap.forEach(function (doc) {
      var d = doc.data();
      d.id = doc.id;
      items.push(d);
    });
    items.sort(function (a, b) { return b.createdAt - a.createdAt; });

    if (items.length === 0) {
      box.innerHTML = "<p>No requests yet.</p>";
      return;
    }

    var html = "";
    for (var i = 0; i < items.length; i++) {
      var d = items[i];
      html += "<div class='order'><b>" + esc(d.status) + "</b> " +
        "<span class='small'>" + esc(new Date(d.createdAt).toLocaleString()) + "</span><br>" +
        esc(d.medicines);
      if (d.pharmacistNote) {
        html += "<div class='note'><b>Pharmacist:</b> " + esc(d.pharmacistNote) + "</div>";
      }
      html += "</div>";
    }
    box.innerHTML = html;
  }).catch(function (e) {
    box.innerHTML = "<p>Could not load your requests: " + esc(e.message) + "</p>";
  });
}

function loadInbox() {
  if (!isPharmacist) { return; }
  var box = document.getElementById("inboxList");
  box.innerHTML = "<p>Loading...</p>";
  db.collection("orders").get().then(function (snap) {
    var items = [];
    snap.forEach(function (doc) {
      var d = doc.data();
      d.id = doc.id;
      items.push(d);
    });
    items.sort(function (a, b) { return b.createdAt - a.createdAt; });

    if (items.length === 0) {
      box.innerHTML = "<p>No requests yet.</p>";
      return;
    }

    var html = "";
    for (var i = 0; i < items.length; i++) {
      var d = items[i];
      var options = "";
      for (var s = 0; s < statusList.length; s++) {
        options += "<option" + (statusList[s] === d.status ? " selected" : "") + ">" + statusList[s] + "</option>";
      }
      html += "<div class='order'>" +
        "<b>" + esc(d.name) + "</b> <span class='small'>" + esc(new Date(d.createdAt).toLocaleString()) + "</span><br>" +
        "Phone: " + esc(d.phone) + "<br>" +
        "Email: " + esc(d.patientEmail) + "<br>" +
        "<b>Medicines:</b> " + esc(d.medicines) + "<br>" +
        "<b>Allergies:</b> " + esc(d.allergies) + "<br>" +
        "<b>Other medicines:</b> " + esc(d.otherMedicines) + "<br>" +
        "<b>Delivery:</b> " + esc(d.delivery) + "<br><br>" +
        "<select id='st-" + d.id + "'>" + options + "</select>" +
        "<textarea id='nt-" + d.id + "' placeholder='Reply to the patient'>" + esc(d.pharmacistNote) + "</textarea>" +
        "<button onclick=\"saveOrder('" + d.id + "')\">Save reply</button>" +
        "</div>";
    }
    box.innerHTML = html;
  }).catch(function (e) {
    box.innerHTML = "<p>Could not load requests: " + esc(e.message) + "</p>";
  });
}

function saveOrder(id) {
  var status = document.getElementById("st-" + id).value;
  var note = document.getElementById("nt-" + id).value;
  db.collection("orders").doc(id).update({
    status: status,
    pharmacistNote: note,
    updatedAt: Date.now()
  }).then(function () {
    alert("Saved.");
    loadInbox();
  }).catch(function (e) {
    alert("Could not save: " + e.message);
  });
}

showTab("list");
