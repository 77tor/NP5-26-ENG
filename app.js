// === 1. FIREBASE KONFIGURASJON ===
const firebaseConfig = {
  apiKey: "AIzaSyA1CvUwB7FcDYcvOhFW35BAyi04Ewwb-pQ",
  authDomain: "np5-26-eng.firebaseapp.com",
  projectId: "np5-26-eng",
  storageBucket: "np5-26-eng.firebasestorage.app",
  messagingSenderId: "556748188532",
  appId: "1:556748188532:web:b814f1c3ea8ebbbd2d9a21",
  measurementId: "G-76MKET5NN3"
};

let db = null;
try {
  if (window.firebase) {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
  }
} catch (err) {
  console.warn("Feil ved oppstart av Firebase:", err);
}

// === 2. ROLLESTYRING & AKTIV BRUKER ===
let userRole = null; // "student" eller "teacher"
let currentStudent = null;
let activeTasks = TASKS;

function getCurrentSchoolPeriod(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  return month >= 8 ? `Høsten ${year}` : `Våren ${year}`;
}

function generateSchoolPeriods() {
  const currentYear = new Date().getFullYear();
  const periods = [];
  for (let y = currentYear - 1; y <= currentYear + 2; y++) {
    periods.push(`Våren ${y}`);
    periods.push(`Høsten ${y}`);
  }
  return periods;
}

// === 3. TILSTAND FOR PRØVEN ===
let currentIndex = 0;
let debugCoords = false;
let showAnswerArea = false;
let selectedOrderCardId = null;
let selectedDragItemId = null;

// Lagrer elevens svar og antall avspillinger per oppgave
const userAnswers = {};
const playCounts = {};
let activeAudio = null;

// Elementer
const taskContainer = document.getElementById("task-container");
const paginationList = document.getElementById("pagination-list");
const prevBtn = document.getElementById("prev-btn");
const nextBtn = document.getElementById("next-btn");
const overviewBtn = document.getElementById("overview-btn");
const overviewModal = document.getElementById("overview-modal");
const closeOverview = document.getElementById("close-overview");
const overviewGrid = document.getElementById("overview-grid");
const finishTestBtn = document.getElementById("finish-test-btn");
const totalTasksCount = document.getElementById("total-tasks-count");
const debugCoordBtn = document.getElementById("debug-coord-btn");

function init() {
  const actualTasks = activeTasks.filter(t => t.type !== "info");
  totalTasksCount.textContent = actualTasks.length;

  renderPagination();
  renderTask(currentIndex);

  prevBtn.addEventListener("click", () => {
    if (currentIndex > 0) goToTask(currentIndex - 1);
  });

  nextBtn.addEventListener("click", () => {
    if (currentIndex < activeTasks.length - 1) {
      goToTask(currentIndex + 1);
    } else {
      openOverview();
    }
  });

  overviewBtn.addEventListener("click", openOverview);
  closeOverview.addEventListener("click", () => overviewModal.classList.add("hidden"));
  finishTestBtn.addEventListener("click", showResults);

  const showAnswerBtn = document.getElementById("show-answer-btn");

  debugCoordBtn.addEventListener("click", () => {
    debugCoords = !debugCoords;
    debugCoordBtn.textContent = `Koordinat-hjelper: ${debugCoords ? "PÅ" : "AV"}`;
    debugCoordBtn.classList.toggle("active", debugCoords);
  });

  showAnswerBtn.addEventListener("click", () => {
    showAnswerArea = !showAnswerArea;
    showAnswerBtn.textContent = `Vis fasit-område: ${showAnswerArea ? "PÅ" : "AV"}`;
    showAnswerBtn.classList.toggle("active-answer", showAnswerArea);
    renderTask(currentIndex);
  });
}


function stopActiveAudio() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
}

function goToTask(index) {
  if (index < 0 || index >= activeTasks.length) return;
  stopActiveAudio();
  selectedOrderCardId = null;
  selectedDragItemId = null;
  currentIndex = index;
  renderTask(currentIndex);
  renderPagination();
}

// Lager en Udir-style lydavspiller med fungerende pause/fortsett
function createAudioPlayer(label, src, playKey, maxPlays = null) {
  const block = document.createElement("div");
  block.className = "audio-block";

  if (label) {
    const lbl = document.createElement("label");
    lbl.textContent = label;
    block.appendChild(lbl);
  }

  const player = document.createElement("div");
  player.className = "udir-player";

  const playBtn = document.createElement("button");
  playBtn.className = "play-btn";
  playBtn.innerHTML = "&#9654;";

  const used = playCounts[playKey] || 0;
  if (maxPlays !== null && used >= maxPlays) {
    playBtn.disabled = true;
  }

  let counterEl = null;
  if (maxPlays !== null) {
    counterEl = document.createElement("div");
    counterEl.className = "play-counter";
    counterEl.textContent = `SPILL AV: ${used} / ${maxPlays}`;
  }

  const progressArea = document.createElement("div");
  progressArea.className = "progress-area";
  const progressFill = document.createElement("div");
  progressFill.className = "progress-fill";
  progressArea.appendChild(progressFill);

  const volumeArea = document.createElement("div");
  volumeArea.className = "volume-area";
  volumeArea.innerHTML = `<span>&#128266;</span>`;
  const volSlider = document.createElement("input");
  volSlider.type = "range";
  volSlider.min = 0;
  volSlider.max = 1;
  volSlider.step = 0.1;
  volSlider.value = 1;
  volSlider.className = "volume-slider";
  volumeArea.appendChild(volSlider);

  player.appendChild(playBtn);
  if (counterEl) player.appendChild(counterEl);
  player.appendChild(progressArea);
  player.appendChild(volumeArea);
  block.appendChild(player);

  const audio = new Audio(src);
  let isPausedMidTrack = false;

  volSlider.addEventListener("input", () => {
    audio.volume = volSlider.value;
  });

  audio.addEventListener("timeupdate", () => {
    if (audio.duration) {
      const pct = (audio.currentTime / audio.duration) * 100;
      progressFill.style.width = `${pct}%`;
    }
  });

  audio.addEventListener("pause", () => {
    playBtn.innerHTML = "&#9654;";
  });

  audio.addEventListener("ended", () => {
    isPausedMidTrack = false;
    playBtn.innerHTML = "&#9654;";
    progressFill.style.width = "0%";
    activeAudio = null;
    if (maxPlays !== null && (playCounts[playKey] || 0) >= maxPlays) {
      playBtn.disabled = true;
    }
  });

  playBtn.addEventListener("click", () => {
    // 1. Hvis denne lyden allerede spiller -> sett på pause
    if (!audio.paused) {
      audio.pause();
      isPausedMidTrack = true;
      return;
    }

    // 2. Hvis lyden er satt på pause midt i sporet -> fortsett uten å øke telleren
    if (isPausedMidTrack && audio.currentTime > 0 && !audio.ended) {
      if (activeAudio && activeAudio !== audio) {
        stopActiveAudio();
      }
      activeAudio = audio;
      playBtn.innerHTML = "&#9646;&#9646;";
      audio.play();
      return;
    }

    // 3. Start avspilling fra begynnelsen (teller som et nytt forsøk)
    const currentCount = playCounts[playKey] || 0;
    if (maxPlays !== null && currentCount >= maxPlays) return;

    stopActiveAudio();
    playCounts[playKey] = currentCount + 1;
    if (counterEl) {
      counterEl.textContent = `SPILL AV: ${playCounts[playKey]} / ${maxPlays}`;
    }

    activeAudio = audio;
    isPausedMidTrack = false;
    playBtn.innerHTML = "&#9646;&#9646;";
    audio.play().catch(() => {
      alert(`Fant ikke lydfilen: ${src}\nSjekk at filen ligger i riktig mappe.`);
      playBtn.innerHTML = "&#9654;";
    });
  });

  return block;
}



function renderTask(index) {
  const task = activeTasks[index];
  taskContainer.innerHTML = "";

  prevBtn.disabled = index === 0;

// Infoskjerm ("i")
  if (task.type === "info") {
    if (task.layout === "answer-key") {
      const wrap = document.createElement("div");
      wrap.className = "answer-key-container";
      wrap.innerHTML = `<h2 class="answer-key-title">${task.title || "Answer key"}</h2>`;

      const table = document.createElement("table");
      table.className = "answer-key-table";
      table.innerHTML = `
        <thead>
          <tr>
            <th style="width:65px;">Task</th>
            <th style="width:165px;">Format</th>
            <th>Question/Instruction</th>
            <th style="width:340px;">Answer</th>
          </tr>
        </thead>
      `;

      const tbody = document.createElement("tbody");
      (task.rows || []).forEach(r => {
        const tr = document.createElement("tr");
        if (r.section) {
          tr.className = "section-row";
          tr.innerHTML = `<td></td><td>${r.section}</td><td></td><td></td>`;
        } else {
          tr.innerHTML = `
            <td><strong>${r.task}</strong></td>
            <td>${r.format}</td>
            <td>${r.question}</td>
            <td>${r.answer}</td>
          `;
        }
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      wrap.appendChild(table);
      taskContainer.appendChild(wrap);
      return;
    }

    if (task.layout === "clean") {
      const wrap = document.createElement("div");
      wrap.className = "clean-info-screen";

      if (task.instructionAudio) {
        const row = document.createElement("div");
        row.className = "audio-row single";
        row.appendChild(createAudioPlayer("", task.instructionAudio, `${task.id}-instr`, task.maxPlays || null));
        wrap.appendChild(row);
      }

      (task.lines || []).forEach(line => {
        const p = document.createElement("p");
        p.className = "clean-info-line";
        p.textContent = line;
        wrap.appendChild(p);
      });

      taskContainer.appendChild(wrap);
      return;
    }

    const box = document.createElement("div");
    box.className = "info-box";
    box.innerHTML = `<h2>${task.title}</h2><p>${task.text}</p>`;
    taskContainer.appendChild(box);

    if (task.instructionAudio) {
      const row = document.createElement("div");
      row.className = "audio-row single";
      row.style.marginTop = "20px";
      row.appendChild(createAudioPlayer("Instruction", task.instructionAudio, `${task.id}-instr`, null));
      taskContainer.appendChild(row);
    }
    return;
  }

  // Oppgavetekst øverst (vises hvis oppgaven har prompt)
  if (task.prompt) {
    const promptEl = document.createElement("p");
    promptEl.className = "prompt-text";
    promptEl.textContent = task.prompt;
    taskContainer.appendChild(promptEl);
  }

  // Lydavspillere (vises KUN hvis oppgaven har lydfiler)
  if (task.questionAudio) {
    const gridAudio = document.createElement("div");
    gridAudio.className = "audio-grid-three";

    if (task.instructionAudio) {
      const instrBlock = createAudioPlayer("Instruction", task.instructionAudio, `${task.id}-instr`, null);
      instrBlock.classList.add("pos-instruction");
      gridAudio.appendChild(instrBlock);
    }

    const qBlock = createAudioPlayer("Question", task.questionAudio, `${task.id}-question`, null);
    qBlock.classList.add("pos-question");
    gridAudio.appendChild(qBlock);

    if (task.listeningAudio) {
      const listenBlock = createAudioPlayer("Listening text", task.listeningAudio, `${task.id}-listen`, task.maxPlays || 2);
      listenBlock.classList.add("pos-listening");
      gridAudio.appendChild(listenBlock);
    }

    taskContainer.appendChild(gridAudio);
  } else if (task.instructionAudio || task.listeningAudio) {
    const audioRow = document.createElement("div");
    audioRow.className = "audio-row";

    if (task.instructionAudio) {
      audioRow.appendChild(
        createAudioPlayer("Instruction", task.instructionAudio, `${task.id}-instr`, null)
      );
    }
    if (task.listeningAudio) {
      audioRow.appendChild(
        createAudioPlayer("Listening text", task.listeningAudio, `${task.id}-listen`, task.maxPlays || 2)
      );
    }
    taskContainer.appendChild(audioRow);
  }

  // Lesetekst (for lesedelen, oppgave 16+)
  if (task.readingText) {
    const paragraphs = Array.isArray(task.readingText) ? task.readingText : [task.readingText];

    if (task.sideBox || task.sideImage) {
      const grid = document.createElement("div");
      grid.className = "reading-layout-grid";

      const mainCol = document.createElement("div");
      mainCol.className = "reading-main-col reading-text-box";
      mainCol.style.marginBottom = "0";
      paragraphs.forEach(txt => {
        const p = document.createElement("p");
        p.textContent = txt;
        mainCol.appendChild(p);
      });

      // Boks under teksten (som ordlisten i oppgave 26)
      if (task.sideBox && task.sideBox.position === "below-text") {
        const box = document.createElement("div");
        box.className = "reading-side-box bordered";
        task.sideBox.lines.forEach(line => {
          const p = document.createElement("p");
          p.innerHTML = line;
          box.appendChild(p);
        });
        mainCol.appendChild(box);
      }

      grid.appendChild(mainCol);

      // Boks i midtkolonnen (som Ingredients i oppgave 25)
      if (task.sideBox && task.sideBox.position !== "below-text") {
        const box = document.createElement("div");
        box.className = "reading-side-box";
        task.sideBox.lines.forEach(line => {
          const p = document.createElement("p");
          p.innerHTML = line;
          box.appendChild(p);
        });
        grid.appendChild(box);
      }

      if (task.sideImage) {
        const imgWrap = document.createElement("div");
        imgWrap.className = "reading-side-image";
        imgWrap.innerHTML = `<img src="${task.sideImage}" alt="">`;
        grid.appendChild(imgWrap);
      }

      taskContainer.appendChild(grid);
    } else {
      const readBox = document.createElement("div");
      readBox.className = "reading-text-box";
      paragraphs.forEach(txt => {
        const p = document.createElement("p");
        p.textContent = txt;
        readBox.appendChild(p);
      });
      taskContainer.appendChild(readBox);
    }
  }

  // OPPGAVETYPE 1: Klikk i stort bilde (Hotspot)
  if (task.type === "hotspot") {
    const wrapper = document.createElement("div");
    wrapper.className = "hotspot-wrapper";

    const img = document.createElement("img");
    img.src = task.image;
    img.alt = `Oppgave ${task.number}`;
    wrapper.appendChild(img);

    const saved = userAnswers[task.id];
    if (saved) {
      const marker = document.createElement("div");
      marker.className = "click-marker";
      marker.style.left = `${saved.x}%`;
      marker.style.top = `${saved.y}%`;
      wrapper.appendChild(marker);
    }

    if (showAnswerArea) {
      const areas = task.targetAreas || (task.targetArea ? [task.targetArea] : []);
      areas.forEach(area => {
        const zone = document.createElement("div");
        zone.className = "answer-zone-overlay";
        zone.style.left = `${area.xMin}%`;
        zone.style.top = `${area.yMin}%`;
        zone.style.width = `${area.xMax - area.xMin}%`;
        zone.style.height = `${area.yMax - area.yMin}%`;
        wrapper.appendChild(zone);
      });
    }

    wrapper.addEventListener("click", (e) => {
      const rect = wrapper.getBoundingClientRect();
      const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
      const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;

      if (debugCoords) {
        alert(`Klikk-posisjon:\nX: ${xPct}%\nY: ${yPct}%\n\nBruk f.eks. xMin: ${Math.max(0, Math.floor(xPct - 5))}, xMax: ${Math.min(100, Math.ceil(xPct + 5))}, yMin: ${Math.max(0, Math.floor(yPct - 5))}, yMax: ${Math.min(100, Math.ceil(yPct + 5))}`);
      }

      userAnswers[task.id] = { x: xPct, y: yPct };
      renderTask(index);
      renderPagination();
    });

    taskContainer.appendChild(wrapper);
  }

  // OPPGAVETYPE 2: Velg blant 4 bilder
  if (task.type === "image-choice") {
    if (task.questionText) {
      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = task.questionText;
      taskContainer.appendChild(qHeading);
    }

    const grid = document.createElement("div");
    grid.className = "image-choices-grid";

    task.options.forEach(opt => {
      const card = document.createElement("div");
      card.className = "image-choice-card";
      if (userAnswers[task.id] === opt.id) {
        card.classList.add("selected");
      }
      if (showAnswerArea && opt.id === task.correctOption) {
        card.classList.add("answer-highlight");
      }

      const img = document.createElement("img");
      img.src = opt.image;
      img.alt = opt.alt || opt.id;
      card.appendChild(img);

      card.addEventListener("click", () => {
        userAnswers[task.id] = opt.id;
        renderTask(index);
        renderPagination();
      });

      grid.appendChild(card);
    });

    taskContainer.appendChild(grid);
  }

  // OPPGAVETYPE 3: Tekstalternativer (Flervalg)
  if (task.type === "text-choice") {
    if (task.questionText) {
      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = task.questionText;
      taskContainer.appendChild(qHeading);
    }

    const list = document.createElement("div");
    list.className = "text-choices-list";

    task.options.forEach(opt => {
      const item = document.createElement("div");
      item.className = "text-choice-item";
      if (userAnswers[task.id] === opt.id) {
        item.classList.add("selected");
      }
      if (showAnswerArea && opt.id === task.correctOption) {
        item.classList.add("answer-highlight");
      }

      item.innerHTML = `<span class="radio-circle"></span><span>${opt.text}</span>`;

      item.addEventListener("click", () => {
        userAnswers[task.id] = opt.id;
        renderTask(index);
        renderPagination();
      });

      list.appendChild(item);
    });

    taskContainer.appendChild(list);
  }

  // OPPGAVETYPE 4: Flere flervalgsspørsmål på samme side (f.eks. oppgave 13, 25, 26)
  if (task.type === "multi-text-choice") {
    if (!userAnswers[task.id]) userAnswers[task.id] = {};

    const wrapper = document.createElement("div");
    if (task.columns === 2) {
      wrapper.className = "multi-questions-two-col";
    }

    task.questions.forEach(q => {
      const qBlock = document.createElement("div");
      qBlock.className = "multi-question-block";

      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = q.questionText;
      qBlock.appendChild(qHeading);

      const list = document.createElement("div");
      list.className = "text-choices-list";

      q.options.forEach(opt => {
        const item = document.createElement("div");
        item.className = "text-choice-item";
        if (userAnswers[task.id][q.id] === opt.id) {
          item.classList.add("selected");
        }
        if (showAnswerArea && opt.id === q.correctOption) {
          item.classList.add("answer-highlight");
        }

        item.innerHTML = `<span class="radio-circle"></span><span>${opt.text}</span>`;

        item.addEventListener("click", () => {
          userAnswers[task.id][q.id] = opt.id;
          renderTask(index);
          renderPagination();
        });

        list.appendChild(item);
      });

      qBlock.appendChild(list);
      wrapper.appendChild(qBlock);
    });

    taskContainer.appendChild(wrapper);
  }

  // OPPGAVETYPE 5: Rekkefølgeoppgave med bilder (f.eks. oppgave 14)
  if (task.type === "image-order") {
    const slotCount = task.correctOrder.length;
    if (!userAnswers[task.id]) {
      userAnswers[task.id] = new Array(slotCount).fill(null);
    }
    const currentSlots = userAnswers[task.id];

    const layout = document.createElement("div");
    layout.className = "order-task-layout";

    if (task.givenPicture) {
      const givenWrap = document.createElement("div");
      givenWrap.className = "given-picture-wrapper";
      givenWrap.innerHTML = `
        <div class="given-picture-label">Given picture:</div>
        <div class="given-picture-box">
          <span>0.</span>
          <img src="${task.givenPicture.image}" alt="Given picture">
        </div>
      `;
      layout.appendChild(givenWrap);
    }

    const pool = document.createElement("div");
    pool.className = "order-pool";

    task.items.forEach(item => {
      const isPlaced = currentSlots.includes(item.id);
      const card = document.createElement("div");
      card.className = "order-card";
      if (isPlaced) card.classList.add("used");
      if (selectedOrderCardId === item.id) card.classList.add("selected-for-move");

      card.draggable = !isPlaced;
      card.innerHTML = `<span class="grip-dots">&#8942;&#8942;</span><img src="${item.image}" alt="${item.alt || item.id}">`;

      card.addEventListener("click", () => {
        if (isPlaced) return;
        selectedOrderCardId = (selectedOrderCardId === item.id) ? null : item.id;
        renderTask(index);
      });

      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", item.id);
        selectedOrderCardId = item.id;
      });

      pool.appendChild(card);
    });

    const slotsContainer = document.createElement("div");
    slotsContainer.className = "order-slots-container";

    for (let i = 0; i < slotCount; i++) {
      const row = document.createElement("div");
      row.className = "order-slot-row";

      const num = document.createElement("span");
      num.className = "order-slot-num";
      num.textContent = `${i + 1}.`;
      row.appendChild(num);

      const box = document.createElement("div");
      box.className = "order-slot-box";
      if (showAnswerArea) box.classList.add("correct-slot");

      const placedId = currentSlots[i];
      if (placedId) {
        const placedItem = task.items.find(it => it.id === placedId);
        box.classList.add("filled");
        box.innerHTML = `<span class="grip-dots">&#8942;&#8942;</span><img src="${placedItem.image}" alt="">`;
        if (showAnswerArea) {
          const fasitItem = task.items.find(it => it.id === task.correctOrder[i]);
          box.title = `Fasit plass ${i + 1}: ${fasitItem ? fasitItem.id : ""}`;
        }
      } else if (showAnswerArea) {
        const fasitItem = task.items.find(it => it.id === task.correctOrder[i]);
        box.innerHTML = `<span style="color:#155724;font-size:13px;">Fasit: ${fasitItem ? fasitItem.alt || fasitItem.id : ""}</span>`;
      }

      box.addEventListener("click", () => {
        if (selectedOrderCardId) {
          currentSlots[i] = selectedOrderCardId;
          selectedOrderCardId = null;
        } else if (currentSlots[i]) {
          currentSlots[i] = null;
        }
        renderTask(index);
        renderPagination();
      });

      box.addEventListener("dragover", (e) => e.preventDefault());
      box.addEventListener("drop", (e) => {
        e.preventDefault();
        const draggedId = e.dataTransfer.getData("text/plain") || selectedOrderCardId;
        if (draggedId) {
          const oldIdx = currentSlots.indexOf(draggedId);
          if (oldIdx !== -1) currentSlots[oldIdx] = null;
          currentSlots[i] = draggedId;
          selectedOrderCardId = null;
          renderTask(index);
          renderPagination();
        }
      });

      row.appendChild(box);
      slotsContainer.appendChild(row);
    }

    layout.appendChild(pool);
    layout.appendChild(slotsContainer);
    taskContainer.appendChild(layout);
  }

// OPPGAVETYPE 6: Krysstabell / matrise (f.eks. oppgave 15)
  if (task.type === "table-match") {
    const maxSelections = task.maxSelections || 4;
    if (!Array.isArray(userAnswers[task.id])) {
      userAnswers[task.id] = [];
    }
    const selectedCells = userAnswers[task.id];

    if (task.questionText) {
      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = task.questionText;
      taskContainer.appendChild(qHeading);
    }

    const banner = document.createElement("div");
    banner.className = "matrix-banner";
    banner.textContent = task.helperText || `Du må lage opptil ${maxSelections} koblinger`;
    taskContainer.appendChild(banner);

    const table = document.createElement("table");
    table.className = "matrix-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.className = "empty-corner";
    headRow.appendChild(corner);

    task.columns.forEach(col => {
      const th = document.createElement("th");
      th.textContent = col.label;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    task.rows.forEach(row => {
      const tr = document.createElement("tr");

      const imgTd = document.createElement("td");
      imgTd.className = "row-img-cell";
      imgTd.innerHTML = `<img src="${row.image}" alt="${row.alt || row.id}">`;
      tr.appendChild(imgTd);

      task.columns.forEach(col => {
        const cellKey = `${row.id}:${col.id}`;
        const td = document.createElement("td");
        td.className = "matrix-cell";

        if (selectedCells.includes(cellKey)) {
          td.classList.add("selected");
        }
        if (showAnswerArea && task.correctPairs.includes(cellKey)) {
          td.classList.add("answer-highlight");
        }

        td.innerHTML = `<span class="radio-circle"></span>`;

        td.addEventListener("click", () => {
          const idx = selectedCells.indexOf(cellKey);
          if (idx !== -1) {
            selectedCells.splice(idx, 1);
          } else {
            const existingRowIdx = selectedCells.findIndex(k => k.startsWith(`${row.id}:`));
            if (existingRowIdx !== -1) {
              selectedCells[existingRowIdx] = cellKey;
            } else if (selectedCells.length < maxSelections) {
              selectedCells.push(cellKey);
            } else {
              alert(`Du kan maksimalt velge ${maxSelections} ruter i tabellen. Fjern et kryss først hvis du vil bytte.`);
              return;
            }
          }
          renderTask(index);
          renderPagination();
        });

        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    taskContainer.appendChild(table);
  }

  // OPPGAVETYPE 7: Velg/dra lite bilde inn i stort bilde (oppgave 18 og 19)
  if (task.type === "drag-to-hotspot") {
    if (task.questionText) {
      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = task.questionText;
      taskContainer.appendChild(qHeading);
    }

    const saved = userAnswers[task.id];
    if (!selectedDragItemId && saved) {
      selectedDragItemId = saved.itemId;
    }

    const layout = document.createElement("div");
    layout.className = "drag-hotspot-layout";

    const sidebar = document.createElement("div");
    sidebar.className = "drag-items-sidebar";

    task.items.forEach(it => {
      const box = document.createElement("div");
      box.className = "drag-item-box";
      if (selectedDragItemId === it.id) box.classList.add("selected-item");
      if (showAnswerArea && it.id === task.correctItemId) box.classList.add("answer-highlight");

      box.draggable = true;
      box.innerHTML = `<img src="${it.image}" alt="${it.alt || it.id}">`;

      box.addEventListener("click", () => {
        selectedDragItemId = it.id;
        if (userAnswers[task.id]) {
          userAnswers[task.id].itemId = it.id;
        }
        renderTask(index);
      });

      box.addEventListener("dragstart", (e) => {
        selectedDragItemId = it.id;
        e.dataTransfer.setData("text/plain", it.id);
      });

      sidebar.appendChild(box);
    });

    const wrapper = document.createElement("div");
    wrapper.className = "hotspot-wrapper";

    const img = document.createElement("img");
    img.src = task.image;
    img.alt = `Oppgave ${task.number}`;
    wrapper.appendChild(img);

    if (saved && saved.x !== undefined) {
      const placedItem = task.items.find(it => it.id === saved.itemId);
      if (placedItem) {
        const pin = document.createElement("div");
        pin.className = "placed-item-pin";
        pin.style.left = `${saved.x}%`;
        pin.style.top = `${saved.y}%`;
        pin.innerHTML = `<img src="${placedItem.image}" alt="">`;
        wrapper.appendChild(pin);
      }
    }

    if (showAnswerArea) {
      const areas = task.targetAreas || (task.targetArea ? [task.targetArea] : []);
      areas.forEach(area => {
        const zone = document.createElement("div");
        zone.className = "answer-zone-overlay";
        zone.style.left = `${area.xMin}%`;
        zone.style.top = `${area.yMin}%`;
        zone.style.width = `${area.xMax - area.xMin}%`;
        zone.style.height = `${area.yMax - area.yMin}%`;
        wrapper.appendChild(zone);
      });
    }

    function placeOnImage(clientX, clientY, itemId) {
      const rect = wrapper.getBoundingClientRect();
      const xPct = Math.round(((clientX - rect.left) / rect.width) * 1000) / 10;
      const yPct = Math.round(((clientY - rect.top) / rect.height) * 1000) / 10;

      if (debugCoords) {
        alert(`Klikk-posisjon:\nX: ${xPct}%\nY: ${yPct}%\n\nBruk f.eks. xMin: ${Math.max(0, Math.floor(xPct - 5))}, xMax: ${Math.min(100, Math.ceil(xPct + 5))}, yMin: ${Math.max(0, Math.floor(yPct - 5))}, yMax: ${Math.min(100, Math.ceil(yPct + 5))}`);
      }

      if (!itemId) {
        alert("Klikk først på ett av bildene til venstre (eller dra det inn i bildet).");
        return;
      }

      userAnswers[task.id] = { itemId, x: xPct, y: yPct };
      renderTask(index);
      renderPagination();
    }

    wrapper.addEventListener("click", (e) => {
      placeOnImage(e.clientX, e.clientY, selectedDragItemId);
    });

    wrapper.addEventListener("dragover", (e) => e.preventDefault());
    wrapper.addEventListener("drop", (e) => {
      e.preventDefault();
      const draggedId = e.dataTransfer.getData("text/plain") || selectedDragItemId;
      placeOnImage(e.clientX, e.clientY, draggedId);
    });

    layout.appendChild(sidebar);
    layout.appendChild(wrapper);
    taskContainer.appendChild(layout);
  }

  // OPPGAVETYPE 8: Tekst med nedtrekkslister (oppgave 20)
  if (task.type === "cloze-dropdown") {
    if (!userAnswers[task.id]) userAnswers[task.id] = {};

    const p = document.createElement("div");
    p.className = "cloze-paragraph";

    task.segments.forEach(seg => {
      if (typeof seg === "string") {
        p.appendChild(document.createTextNode(seg));
      } else {
        const select = document.createElement("select");
        select.className = "cloze-select";
        const currentVal = userAnswers[task.id][seg.id] || "";
        if (currentVal) select.classList.add("answered");

        const emptyOpt = document.createElement("option");
        emptyOpt.value = "";
        emptyOpt.textContent = "";
        select.appendChild(emptyOpt);

        seg.options.forEach(optText => {
          const opt = document.createElement("option");
          opt.value = optText;
          opt.textContent = optText;
          if (currentVal === optText) opt.selected = true;
          select.appendChild(opt);
        });

        select.addEventListener("change", () => {
          if (select.value) {
            userAnswers[task.id][seg.id] = select.value;
          } else {
            delete userAnswers[task.id][seg.id];
          }
          renderTask(index);
          renderPagination();
        });

        p.appendChild(select);

        if (showAnswerArea) {
          const tag = document.createElement("span");
          tag.className = "cloze-fasit-tag";
          tag.textContent = `Fasit: ${seg.correct}`;
          p.appendChild(tag);
        }
      }
    });

    taskContainer.appendChild(p);
  }
// OPPGAVETYPE 9: Klikk på riktig navn/ord inne i leseteksten (oppgave 27–31)
  if (task.type === "text-highlight-select") {
    if (task.questionText) {
      const qHeading = document.createElement("div");
      qHeading.className = "question-heading";
      qHeading.textContent = task.questionText;
      taskContainer.appendChild(qHeading);
    }

    const banner = document.createElement("div");
    banner.className = "matrix-banner";
    banner.style.maxWidth = "820px";
    banner.style.marginBottom = "20px";
    banner.textContent = userAnswers[task.id]
      ? `Valgt svar: ${userAnswers[task.id]}`
      : (task.helperText || "Du må velge ett svar");
    taskContainer.appendChild(banner);

    const readBox = document.createElement("div");
    readBox.className = "reading-text-box";

    const escapedNames = task.selectableNames
      .slice()
      .sort((a, b) => b.length - a.length)
      .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const regex = new RegExp(`(${escapedNames.join("|")})`, "g");

    task.paragraphs.forEach(paraText => {
      const p = document.createElement("p");
      const parts = paraText.split(regex);

      parts.forEach(part => {
        if (task.selectableNames.includes(part)) {
          const span = document.createElement("span");
          span.className = "clickable-word";
          span.textContent = part;

          if (userAnswers[task.id] === part) {
            span.classList.add("selected-word");
          }
          if (showAnswerArea && part === task.correctName) {
            span.classList.add("answer-highlight");
          }

          span.addEventListener("click", () => {
            userAnswers[task.id] = (userAnswers[task.id] === part) ? undefined : part;
            renderTask(index);
            renderPagination();
          });

          p.appendChild(span);
        } else {
          p.appendChild(document.createTextNode(part));
        }
      });

      readBox.appendChild(p);
    });

    taskContainer.appendChild(readBox);
  }

  // OPPGAVETYPE 10: Ordbank-tabell + skrivefelt i tekst (oppgave 32)
  if (task.type === "cloze-text-input") {
    if (!userAnswers[task.id]) userAnswers[task.id] = {};

    if (task.wordBank) {
      const table = document.createElement("table");
      table.className = "word-bank-table";
      const tbody = document.createElement("tbody");

      task.wordBank.forEach(rowWords => {
        const tr = document.createElement("tr");
        rowWords.forEach(word => {
          const td = document.createElement("td");
          td.textContent = word;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      taskContainer.appendChild(table);
    }

    const container = document.createElement("div");
    container.className = "cloze-paragraph";

    task.paragraphs.forEach(segments => {
      const p = document.createElement("p");
      p.style.marginBottom = "14px";

      segments.forEach(seg => {
        if (typeof seg === "string") {
          p.appendChild(document.createTextNode(seg));
        } else {
          const input = document.createElement("input");
          input.type = "text";
          input.className = "cloze-input";
          input.autocomplete = "off";
          input.spellcheck = false;

          const currentVal = userAnswers[task.id][seg.id] || "";
          input.value = currentVal;
          if (currentVal.trim()) input.classList.add("answered");

          input.addEventListener("input", () => {
            const val = input.value;
            if (val.trim()) {
              userAnswers[task.id][seg.id] = val;
              input.classList.add("answered");
            } else {
              delete userAnswers[task.id][seg.id];
              input.classList.remove("answered");
            }
            renderPagination();
          });

          p.appendChild(input);

          if (showAnswerArea) {
            const tag = document.createElement("span");
            tag.className = "cloze-fasit-tag";
            tag.textContent = `Fasit: ${seg.correct}`;
            p.appendChild(tag);
          }
        }
      });

      container.appendChild(p);
    });

    taskContainer.appendChild(container);
  }

}


function isTaskAnswered(task) {
  const ans = userAnswers[task.id];
  if (ans === undefined) return false;
  if (task.type === "multi-text-choice") {
    return Object.keys(ans).length === task.questions.length;
  }
  if (task.type === "image-order") {
    return Array.isArray(ans) && ans.every(slot => slot !== null);
  }
  if (task.type === "table-match") {
    return Array.isArray(ans) && ans.length === (task.maxSelections || 4);
  }
if (task.type === "drag-to-hotspot") {
    return Boolean(ans && ans.itemId && ans.x !== undefined);
  }
  if (task.type === "cloze-dropdown") {
    const blanks = task.segments.filter(s => typeof s === "object");
    return blanks.every(b => ans[b.id]);
  }
if (task.type === "cloze-text-input") {
    const blanks = task.paragraphs.flat().filter(s => typeof s === "object");
    return blanks.every(b => ans[b.id] && ans[b.id].trim().length > 0);
  }
  return true;
}

function renderPagination() {
  paginationList.innerHTML = "";

  activeTasks.forEach((task, idx) => {
    const dot = document.createElement("button");
    dot.className = "page-dot";

    if (task.type === "info") {
      dot.classList.add("info-dot");
      dot.textContent = task.label || "i";
    } else {
      dot.textContent = task.number;
      if (isTaskAnswered(task)) {
        dot.classList.add("answered");
      }
    }

    if (idx === currentIndex) {
      dot.classList.add("active");
    }

    dot.addEventListener("click", () => goToTask(idx));
    paginationList.appendChild(dot);
  });
}

function openOverview() {
  overviewGrid.innerHTML = "";

  activeTasks.forEach((task, idx) => {
    if (task.type === "info") return;

    const btn = document.createElement("button");
    btn.className = "page-dot";
    btn.textContent = task.number;
    if (isTaskAnswered(task)) {
      btn.classList.add("answered");
    }
    if (idx === currentIndex) {
      btn.classList.add("active");
    }

    btn.addEventListener("click", () => {
      overviewModal.classList.add("hidden");
      goToTask(idx);
    });

    overviewGrid.appendChild(btn);
  });

  overviewModal.classList.remove("hidden");
}

function showResults() {
  overviewModal.classList.add("hidden");
  stopActiveAudio();

  const resultModal = document.getElementById("result-modal");
  const resultSummary = document.getElementById("result-summary");
  const resultDetails = document.getElementById("result-details");

  let score = 0;
  let total = 0;
  resultDetails.innerHTML = "";

  TASKS.forEach(task => {
    if (task.type === "info") return;
    total++;

    const ans = userAnswers[task.id];
    let isCorrect = false;

    if (task.type === "hotspot" && ans) {
      const areas = task.targetAreas || (task.targetArea ? [task.targetArea] : []);
      isCorrect = areas.some(area =>
        ans.x >= area.xMin &&
        ans.x <= area.xMax &&
        ans.y >= area.yMin &&
        ans.y <= area.yMax
      );
    } else if (task.type === "image-choice" || task.type === "text-choice") {
      isCorrect = ans === task.correctOption;
    } else if (task.type === "multi-text-choice" && ans) {
      isCorrect = task.questions.every(q => ans[q.id] === q.correctOption);
    } else if (task.type === "image-order" && Array.isArray(ans)) {
      isCorrect = task.correctOrder.every((id, idx) => ans[idx] === id);
    } else if (task.type === "table-match" && Array.isArray(ans)) {
      isCorrect =
        ans.length === task.correctPairs.length &&
        task.correctPairs.every(pair => ans.includes(pair));
    } else if (task.type === "drag-to-hotspot" && ans) {
      const areas = task.targetAreas || (task.targetArea ? [task.targetArea] : []);
      const inArea = areas.some(area =>
        ans.x >= area.xMin && ans.x <= area.xMax && ans.y >= area.yMin && ans.y <= area.yMax
      );
      isCorrect = ans.itemId === task.correctItemId && inArea;
    } else if (task.type === "cloze-dropdown" && ans) {
      const blanks = task.segments.filter(s => typeof s === "object");
      isCorrect = blanks.every(b => ans[b.id] === b.correct);
    } else if (task.type === "text-highlight-select") {
      isCorrect = ans === task.correctName;
    } else if (task.type === "cloze-text-input" && ans) {
      const blanks = task.paragraphs.flat().filter(s => typeof s === "object");
      isCorrect = blanks.every(b =>
        ans[b.id] && ans[b.id].trim().toLowerCase() === b.correct.toLowerCase()
      );
    }

    if (isCorrect) score++;

    const answered = isTaskAnswered(task);
    const row = document.createElement("div");
    row.className = `result-row ${isCorrect ? "correct" : "wrong"}`;
    row.textContent = `Oppgave ${task.number}: ${isCorrect ? "Riktig" : (answered ? "Feil svar" : "Ikke besvart")}`;
    resultDetails.appendChild(row);
  });

  resultSummary.innerHTML = `<strong>Poengsum: ${score} av ${total} riktige</strong>`;
  resultModal.classList.remove("hidden");
}


function startTestAsStudent(studentInfo) {
  userRole = "student";
  currentStudent = studentInfo;
  activeTasks = TASKS.filter(t => t.id !== "info-answer-key");

  showAnswerArea = false;
  debugCoords = false;
  const teacherTools = document.getElementById("teacher-tools");
  if (teacherTools) teacherTools.style.display = "none";

  document.getElementById("portal-overlay").classList.add("hidden");
  currentIndex = 0;
  renderTask(currentIndex);
  renderPagination();
}

function startTestAsTeacher() {
  userRole = "teacher";
  currentStudent = null;
  activeTasks = TASKS;

  const teacherTools = document.getElementById("teacher-tools");
  if (teacherTools) teacherTools.style.display = "";

  document.getElementById("portal-overlay").classList.add("hidden");
  currentIndex = 0;
  renderTask(currentIndex);
  renderPagination();
}

init();