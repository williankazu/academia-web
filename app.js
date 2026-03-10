const STORAGE_KEY = "academia-web-data-v1";

const DEFAULT_STATE = { 
  profile: {
    name: "",
    weightKg: 72.3, 
    bodyFatPct: 18.4,
  },
  water: {
    dashboard: 1.2,
    nutrition: 1.8,
  },
  nutrition: {
    goalKcal: 2200,
    consumedKcal: 1450,
    meals: [
      {
        title: "Café da Manhã",
        description: "Aveia, Banana, Ovos Mexidos",
        calories: 450,
        macros: "P: 25g | C: 50g | F: 12g",
      },
      {
        title: "Almoço",
        description: "Frango Grelhado, Arroz Integral, Salada",
        calories: 620,
        macros: "P: 45g | C: 65g | F: 18g",
      },
      {
        title: "Lanche da Tarde",
        description: "Shake de Whey, Amêndoas",
        calories: 380,
        macros: "P: 30g | C: 15g | F: 22g",
      },
    ],
    dinnerAdded: false,
  },
  workout: {
    exerciseIndex: 0,
  },
};

const roundToTenths = (value) => Math.round(value * 10) / 10;

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function toFiniteNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sanitizeProfileName(value, fallback = "") {
  const normalized = String(value ?? fallback).trim().replace(/\s+/g, " ");
  return normalized.slice(0, 60);
}

function sanitizeMeal(meal) {
  if (!meal || typeof meal !== "object") return null;

  const title = String(meal.title || "").trim();
  const description = String(meal.description || "").trim();
  const macros = String(meal.macros || "").trim();
  const calories = Math.max(0, Math.round(toFiniteNumber(meal.calories, 0)));

  if (!title || !description) return null;

  return {
    title,
    description,
    calories,
    macros,
  };
}

function normalizeState(rawState) {
  const fallback = deepClone(DEFAULT_STATE);
  const mealsSource = Array.isArray(rawState?.nutrition?.meals) ? rawState.nutrition.meals : fallback.nutrition.meals;
  const meals = mealsSource.map(sanitizeMeal).filter(Boolean);

  return {
    profile: {
      name: sanitizeProfileName(rawState?.profile?.name, fallback.profile.name),
      weightKg: roundToTenths(toFiniteNumber(rawState?.profile?.weightKg, fallback.profile.weightKg)),
      bodyFatPct: roundToTenths(toFiniteNumber(rawState?.profile?.bodyFatPct, fallback.profile.bodyFatPct)),
    },
    water: {
      dashboard: roundToTenths(toFiniteNumber(rawState?.water?.dashboard, fallback.water.dashboard)),
      nutrition: roundToTenths(toFiniteNumber(rawState?.water?.nutrition, fallback.water.nutrition)),
    },
    nutrition: {
      goalKcal: Math.max(0, Math.round(toFiniteNumber(rawState?.nutrition?.goalKcal, fallback.nutrition.goalKcal))),
      consumedKcal: Math.max(0, Math.round(toFiniteNumber(rawState?.nutrition?.consumedKcal, fallback.nutrition.consumedKcal))),
      meals: meals.length ? meals : fallback.nutrition.meals,
      dinnerAdded:
        rawState?.nutrition?.dinnerAdded === true ||
        meals.some((meal) => meal.title.trim().toLowerCase() === "jantar"),
    },
    workout: {
      exerciseIndex: Math.max(
        0,
        Math.min(
          DEFAULT_STATE.workout.exerciseIndex + 2,
          Math.round(toFiniteNumber(rawState?.workout?.exerciseIndex, fallback.workout.exerciseIndex)),
        ),
      ),
    },
  };
}

function loadState() {
  try {
    const serialized = window.localStorage.getItem(STORAGE_KEY);
    if (!serialized) return deepClone(DEFAULT_STATE);
    return normalizeState(JSON.parse(serialized));
  } catch {
    return deepClone(DEFAULT_STATE);
  }
}

let appState = loadState();

function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch {
    // Ignore storage failures and keep the UI interactive.
  }
}

function getState() {
  return appState;
}

function updateState(updater) {
  const candidate = typeof updater === "function" ? updater(deepClone(appState)) : updater;
  appState = normalizeState(candidate ?? appState);
  saveState();
  return appState;
}

function escapeCsvValue(value) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function serializeCsv(rows) {
  return rows.map((row) => row.map(escapeCsvValue).join(",")).join("\n");
}

function detectCsvDelimiter(text) {
  const firstLine = String(text || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .find((line) => line.trim().length);

  if (!firstLine) return ",";
  return firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
}

function parseCsv(text) {
  const rows = [];
  const source = String(text || "").replace(/^\uFEFF/, "");
  const delimiter = detectCsvDelimiter(source);
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (character === '"') {
      inQuotes = true;
    } else if (character === delimiter) {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell);
      if (row.some((value) => value !== "")) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else if (character !== "\r") {
      cell += character;
    }
  }

  row.push(cell);
  if (row.some((value) => value !== "")) {
    rows.push(row);
  }

  return rows;
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function exportDataAsCsv() {
  const state = getState();
  const rows = [
    ["record_type", "name", "value", "description", "calories", "macros"],
    ["meta", "exported_at", new Date().toISOString(), "", "", ""],
    ["profile", "name", state.profile.name, "", "", ""],
    ["profile", "weightKg", state.profile.weightKg, "", "", ""],
    ["profile", "bodyFatPct", state.profile.bodyFatPct, "", "", ""],
    ["water", "dashboard", state.water.dashboard, "", "", ""],
    ["water", "nutrition", state.water.nutrition, "", "", ""],
    ["nutrition", "goalKcal", state.nutrition.goalKcal, "", "", ""],
    ["nutrition", "consumedKcal", state.nutrition.consumedKcal, "", "", ""],
  ];

  state.nutrition.meals.forEach((meal) => {
    rows.push(["meal", meal.title, "", meal.description, meal.calories, meal.macros]);
  });

  const today = new Date().toISOString().slice(0, 10);
  downloadFile(serializeCsv(rows), `academia-dados-${today}.csv`, "text/csv;charset=utf-8");
}

function importDataFromCsv(text) {
  const rows = parseCsv(text);

  if (!rows.length || rows[0][0] !== "record_type") {
    throw new Error("Arquivo CSV inválido. Exporte um arquivo pelo próprio site e tente novamente.");
  }

  const nextState = deepClone(getState());
  let sawMealRows = false;
  let sawConsumedCalories = false;
  const importedMeals = [];

  rows.slice(1).forEach((columns) => {
    const [recordType = "", name = "", value = "", description = "", calories = "", macros = ""] = columns;

    switch (recordType.trim()) {
      case "profile":
        if (name === "name") {
          nextState.profile.name = sanitizeProfileName(value, nextState.profile.name);
        }
        if (name === "weightKg") {
          nextState.profile.weightKg = roundToTenths(toFiniteNumber(value, nextState.profile.weightKg));
        }
        if (name === "bodyFatPct") {
          nextState.profile.bodyFatPct = roundToTenths(toFiniteNumber(value, nextState.profile.bodyFatPct));
        }
        break;
      case "water":
        if (name === "dashboard" || name === "nutrition") {
          nextState.water[name] = roundToTenths(toFiniteNumber(value, nextState.water[name]));
        }
        break;
      case "nutrition":
        if (name === "goalKcal") {
          nextState.nutrition.goalKcal = Math.max(0, Math.round(toFiniteNumber(value, nextState.nutrition.goalKcal)));
        }
        if (name === "consumedKcal") {
          nextState.nutrition.consumedKcal = Math.max(
            0,
            Math.round(toFiniteNumber(value, nextState.nutrition.consumedKcal)),
          );
          sawConsumedCalories = true;
        }
        break;
      case "meal": {
        sawMealRows = true;
        const meal = sanitizeMeal({
          title: name,
          description,
          calories,
          macros,
        });
        if (meal) importedMeals.push(meal);
        break;
      }
      default:
        break;
    }
  });

  if (sawMealRows) {
    nextState.nutrition.meals = importedMeals.length ? importedMeals : deepClone(DEFAULT_STATE.nutrition.meals);
    nextState.nutrition.dinnerAdded = nextState.nutrition.meals.some(
      (meal) => meal.title.trim().toLowerCase() === "jantar",
    );

    if (!sawConsumedCalories) {
      nextState.nutrition.consumedKcal = nextState.nutrition.meals.reduce(
        (total, meal) => total + meal.calories,
        0,
      );
    }
  }

  return updateState(() => nextState);
}

function setupWaterWidgets() {
  document.querySelectorAll("[data-water-widget]").forEach((widget) => {
    const widgetKey = widget.dataset.waterWidget;
    const goal = Number(widget.dataset.waterGoal || 0);
    const storedCurrent = widgetKey ? getState().water[widgetKey] : null;
    let current = Number.isFinite(storedCurrent) ? storedCurrent : Number(widget.dataset.waterCurrent || 0);
    const currentDisplays = widget.querySelectorAll("[data-water-current-display]");
    const goalDisplays = widget.querySelectorAll("[data-water-goal-display]");
    const bars = widget.querySelectorAll("[data-water-bar]");
    const progressBar = widget.querySelector("[data-water-progress]");
    const progressLabel = widget.querySelector("[data-water-progress-label]");

    const persist = () => {
      if (!widgetKey) return;
      updateState((state) => {
        state.water[widgetKey] = current;
        return state;
      });
    };

    const render = () => {
      const ratio = goal > 0 ? Math.min(current / goal, 1) : 0;
      currentDisplays.forEach((element) => {
        element.textContent = current.toFixed(1);
      });
      goalDisplays.forEach((element) => {
        element.textContent = goal.toFixed(1);
      });
      if (progressBar) {
        progressBar.style.width = `${Math.round(ratio * 100)}%`;
      }
      if (progressLabel) {
        progressLabel.textContent = `${Math.round(ratio * 100)}%`;
      }
      if (bars.length) {
        const filledBars = Math.round(ratio * bars.length);
        bars.forEach((bar, index) => {
          const filled = index < filledBars;
          bar.classList.toggle("bg-primary", filled);
          bar.classList.toggle("bg-primary/20", !filled);
        });
      }
    };

    widget.querySelectorAll("[data-water-add]").forEach((button) => {
      button.addEventListener("click", () => {
        const increment = Number(button.dataset.waterAdd || 0);
        current = roundToTenths(Math.min(goal, current + increment));
        widget.dataset.waterCurrent = String(current);
        persist();
        render();
      });
    });

    render();
  });
}

function setupWorkoutPage() {
  const page = document.querySelector('[data-page="workout"]');
  if (!page) return;

  const progressCount = page.querySelector("[data-workout-progress-count]");
  const progressFill = page.querySelector("[data-workout-progress-fill]");
  const progressLabel = page.querySelector("[data-workout-progress-label]");
  const restButton = page.querySelector("[data-rest-button]");
  const restSeconds = page.querySelector("[data-rest-seconds]");
  const nextExerciseButton = page.querySelector("[data-next-exercise]");
  const currentExerciseElements = page.querySelectorAll("[data-current-exercise]");
  const currentFocus = page.querySelector("[data-current-focus]");
  const currentCue = page.querySelector("[data-current-cue]");
  const upcomingExercise = page.querySelector("[data-upcoming-exercise]");
  const tbody = page.querySelector("[data-sets-body]");

  let restRemaining = 90;
  let restTimerId = null;
  let exerciseIndex = getState().workout.exerciseIndex;

  const exercises = [
    {
      name: "Supino Reto (Barbell Bench Press)",
      focus: "Foco em movimentos concêntricos explosivos e excêntricos controlados.",
      cue: '"Mantenha os pés firmes no chão, faça um leve arco na lombar e empurre a barra com controle."',
      next: "Crucifixo Inclinado com Halteres",
    },
    {
      name: "Crucifixo Inclinado com Halteres",
      focus: "Controle o alongamento no peitoral superior e mantenha a escápula estabilizada.",
      cue: '"Desça até sentir o alongamento, sem perder o arco natural do peito."',
      next: "Tríceps na Polia com Barra",
    },
    {
      name: "Tríceps na Polia com Barra",
      focus: "Finalize o bloco com extensão completa e cotovelos fixos.",
      cue: '"Evite balançar o tronco e contraia o tríceps no final de cada repetição."',
      next: "Treino concluído",
    },
  ];

  const renderExercise = () => {
    const exercise = exercises[exerciseIndex];
    currentExerciseElements.forEach((element) => {
      element.textContent = exercise.name;
    });
    if (currentFocus) currentFocus.textContent = exercise.focus;
    if (currentCue) currentCue.textContent = exercise.cue;
    if (upcomingExercise) upcomingExercise.textContent = exercise.next;
  };

  const renderProgress = () => {
    const totalExercises = 6;
    const completedExercises = Math.min(2 + exerciseIndex, totalExercises);
    const ratio = completedExercises / totalExercises;
    if (progressCount) progressCount.textContent = `${completedExercises} / ${totalExercises} Exercícios`;
    if (progressFill) progressFill.style.width = `${Math.round(ratio * 100)}%`;
    if (progressLabel) {
      progressLabel.textContent = `Continue assim! Você já concluiu ${Math.round(ratio * 100)}% da sua rotina.`;
    }
  };

  const resetRestTimer = () => {
    if (restTimerId) {
      window.clearInterval(restTimerId);
      restTimerId = null;
    }
    restRemaining = 90;
    if (restSeconds) restSeconds.textContent = `${restRemaining}s`;
    if (restButton) restButton.dataset.running = "false";
  };

  page.addEventListener("click", (event) => {
    const completeButton = event.target.closest("[data-set-complete]");
    if (completeButton) {
      const icon = completeButton.querySelector(".material-symbols-outlined");
      const isDone = completeButton.dataset.done === "true";
      completeButton.dataset.done = String(!isDone);
      completeButton.classList.toggle("border-primary", !isDone);
      completeButton.classList.toggle("bg-primary", !isDone);
      completeButton.classList.toggle("text-white", !isDone);
      if (icon) {
        icon.classList.toggle("text-transparent", isDone);
        icon.classList.toggle("text-white", !isDone);
        icon.classList.toggle("hover:text-primary", isDone);
      }
      return;
    }

    if (event.target.closest("[data-add-set]") && tbody) {
      const row = document.createElement("tr");
      const setNumber = tbody.querySelectorAll("tr").length + 1;
      row.className = "bg-white dark:bg-slate-800/20";
      row.innerHTML = `
        <td class="px-4 py-4 font-bold text-slate-900 dark:text-slate-100">${setNumber}</td>
        <td class="px-4 py-4">
          <input class="w-20 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm focus:ring-primary focus:border-primary" placeholder="60" type="number" />
        </td>
        <td class="px-4 py-4">
          <input class="w-16 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm focus:ring-primary focus:border-primary" placeholder="10" type="number" />
        </td>
        <td class="px-4 py-4 text-right">
          <button class="inline-flex items-center justify-center size-6 rounded-full border-2 border-slate-300 dark:border-slate-600 hover:border-primary transition-colors" data-set-complete="true" data-done="false">
            <span class="material-symbols-outlined text-sm text-transparent hover:text-primary">check</span>
          </button>
        </td>
      `;
      tbody.appendChild(row);
    }
  });

  if (restButton && restSeconds) {
    restButton.addEventListener("click", () => {
      if (restTimerId) {
        resetRestTimer();
        return;
      }
      restButton.dataset.running = "true";
      restTimerId = window.setInterval(() => {
        restRemaining -= 1;
        restSeconds.textContent = `${restRemaining}s`;
        if (restRemaining <= 0) {
          resetRestTimer();
        }
      }, 1000);
    });
  }

  if (nextExerciseButton) {
    nextExerciseButton.addEventListener("click", () => {
      exerciseIndex = Math.min(exerciseIndex + 1, exercises.length - 1);
      updateState((state) => {
        state.workout.exerciseIndex = exerciseIndex;
        return state;
      });
      resetRestTimer();
      renderExercise();
      renderProgress();
    });
  }

  renderExercise();
  renderProgress();
  resetRestTimer();
}

function createMealCardElement(meal) {
  const card = document.createElement("div");
  card.className =
    "bg-white dark:bg-slate-900 rounded-xl p-6 border border-primary/5 flex items-center justify-between shadow-sm";

  const content = document.createElement("div");
  content.className = "flex items-center gap-5";

  const iconWrap = document.createElement("div");
  iconWrap.className = "h-14 w-14 rounded-xl bg-primary/10 flex items-center justify-center text-primary";
  iconWrap.innerHTML = '<span class="material-symbols-outlined">restaurant</span>';

  const textWrap = document.createElement("div");
  const title = document.createElement("h5");
  title.className = "font-bold text-lg";
  title.textContent = meal.title;
  const description = document.createElement("p");
  description.className = "text-sm text-slate-500";
  description.textContent = meal.description;

  textWrap.append(title, description);
  content.append(iconWrap, textWrap);

  const meta = document.createElement("div");
  meta.className = "text-right";

  const calories = document.createElement("p");
  calories.className = "text-lg font-black";
  calories.textContent = `${meal.calories} `;

  const unit = document.createElement("span");
  unit.className = "text-sm font-bold text-slate-400";
  unit.textContent = "kcal";
  calories.appendChild(unit);

  const macros = document.createElement("p");
  macros.className = "text-xs font-semibold text-blue-500";
  macros.textContent = meal.macros;

  meta.append(calories, macros);
  card.append(content, meta);

  return card;
}

function createDinnerEmptyStateElement() {
  const state = document.createElement("div");
  state.className =
    "bg-slate-50 dark:bg-slate-800/50 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-8 flex flex-col items-center justify-center gap-3";
  state.innerHTML = `
    <div class="text-slate-400 dark:text-slate-600 flex flex-col items-center">
      <span class="material-symbols-outlined text-4xl mb-2">dinner_dining</span>
      <h5 class="font-bold text-lg text-slate-600 dark:text-slate-400">Jantar</h5>
      <p class="text-sm">Nenhum item registrado ainda</p>
    </div>
    <button class="mt-2 bg-white dark:bg-slate-900 border border-primary/30 text-primary font-bold px-6 py-2 rounded-lg hover:bg-primary hover:text-white transition-all" data-add-dinner>Registrar Jantar</button>
  `;
  return state;
}

function setupNutritionPage() {
  const page = document.querySelector('[data-page="nutrition"]');
  if (!page) return;

  const consumed = page.querySelector("[data-calories-consumed]");
  const remaining = page.querySelector("[data-calories-remaining]");
  const progress = page.querySelector("[data-calorie-progress]");
  const progressLabel = page.querySelector("[data-calorie-progress-label]");
  const mealList = page.querySelector("[data-meal-list]");
  const addMealButton = page.querySelector("[data-add-meal]");
  const nutritionState = getState().nutrition;

  let consumedValue = nutritionState.consumedKcal;
  const goalValue = nutritionState.goalKcal;
  let meals = deepClone(nutritionState.meals);
  let dinnerAdded =
    nutritionState.dinnerAdded || meals.some((meal) => meal.title.trim().toLowerCase() === "jantar");

  const persistNutritionState = () => {
    updateState((state) => {
      state.nutrition.goalKcal = goalValue;
      state.nutrition.consumedKcal = consumedValue;
      state.nutrition.meals = deepClone(meals);
      state.nutrition.dinnerAdded = dinnerAdded;
      return state;
    });
  };

  const renderCalories = () => {
    const percentage = Math.min(Math.round((consumedValue / goalValue) * 100), 100);
    const remainingValue = Math.max(goalValue - consumedValue, 0);
    if (consumed) consumed.textContent = consumedValue.toLocaleString("pt-BR");
    if (remaining) remaining.textContent = remainingValue.toLocaleString("pt-BR");
    if (progress) progress.style.width = `${percentage}%`;
    if (progressLabel) progressLabel.textContent = `${percentage}%`;
  };

  const renderMealList = () => {
    if (!mealList) return;
    mealList.innerHTML = "";
    meals.forEach((meal) => {
      mealList.appendChild(createMealCardElement(meal));
    });
    if (!dinnerAdded) {
      mealList.appendChild(createDinnerEmptyStateElement());
    }
  };

  if (addMealButton) {
    addMealButton.addEventListener("click", () => {
      const meal = {
        title: "Lanche Extra",
        description: "Iogurte proteico com frutas vermelhas",
        calories: 210,
        macros: "P: 18g | C: 20g | F: 6g",
      };
      meals.push(meal);
      consumedValue += meal.calories;
      renderCalories();
      renderMealList();
      persistNutritionState();
    });
  }

  page.addEventListener("click", (event) => {
    if (!event.target.closest("[data-add-dinner]") || dinnerAdded) return;

    const dinner = {
      title: "Jantar",
      description: "Salmão, batata-doce e legumes",
      calories: 480,
      macros: "P: 38g | C: 42g | F: 16g",
    };

    dinnerAdded = true;
    meals.push(dinner);
    consumedValue += dinner.calories;
    renderCalories();
    renderMealList();
    persistNutritionState();
  });

  renderCalories();
  renderMealList();
}

function setupProgressPage() {
  const page = document.querySelector('[data-page="progress"]');
  if (!page) return;

  const metrics = {
    weight: {
      heading: "Evolução do Peso (30 Dias)",
      delta: "-4.5kg",
      change: "2.8%",
      currentLabel: "Peso Atual",
      format: (state) => `${state.profile.weightKg.toFixed(1)} kg`,
    },
    bodyfat: {
      heading: "Evolução da Gordura Corporal (30 Dias)",
      delta: "-3.2%",
      change: "4.1%",
      currentLabel: "Gordura Atual",
      format: (state) => `${state.profile.bodyFatPct.toFixed(1)}%`,
    },
  };

  const heading = page.querySelector("[data-progress-heading]");
  const delta = page.querySelector("[data-progress-delta]");
  const change = page.querySelector("[data-progress-change]");
  const currentLabel = page.querySelector("[data-progress-current-label]");
  const currentValue = page.querySelector("[data-progress-current-value]");
  const nameInput = page.querySelector("[data-profile-name-input]");
  const weightInput = page.querySelector("[data-profile-weight-input]");
  const bodyFatInput = page.querySelector("[data-profile-bodyfat-input]");
  const saveButton = page.querySelector("[data-save-profile]");
  const exportButton = page.querySelector("[data-export-csv]");
  const importButton = page.querySelector("[data-import-trigger]");
  const importFileInput = page.querySelector("[data-import-file]");
  const importStatus = page.querySelector("[data-import-status]");
  const managerWater = page.querySelector("[data-manager-water]");
  const managerMeals = page.querySelector("[data-manager-meals]");
  const managerStorage = page.querySelector("[data-manager-storage]");
  const managerName = page.querySelector("[data-manager-name]");

  let activeMetric = "weight";

  const setStatus = (message, tone = "neutral") => {
    if (!importStatus) return;
    importStatus.textContent = message;
    importStatus.classList.remove("text-slate-500", "text-emerald-600", "text-rose-600");
    if (tone === "success") {
      importStatus.classList.add("text-emerald-600");
      return;
    }
    if (tone === "error") {
      importStatus.classList.add("text-rose-600");
      return;
    }
    importStatus.classList.add("text-slate-500");
  };

  const renderMetric = () => {
    const state = getState();
    const metric = metrics[activeMetric];
    if (!metric) return;

    if (heading) heading.textContent = metric.heading;
    if (delta) delta.textContent = metric.delta;
    if (change) change.textContent = metric.change;
    if (currentLabel) currentLabel.textContent = metric.currentLabel;
    if (currentValue) currentValue.textContent = metric.format(state);
  };

  const renderManager = () => {
    const state = getState();
    if (nameInput) nameInput.value = state.profile.name;
    if (weightInput) weightInput.value = state.profile.weightKg.toFixed(1);
    if (bodyFatInput) bodyFatInput.value = state.profile.bodyFatPct.toFixed(1);
    if (managerWater) managerWater.textContent = `${state.water.nutrition.toFixed(1)} L`;
    if (managerMeals) managerMeals.textContent = `${state.nutrition.meals.length} refeições`;
    if (managerStorage) managerStorage.textContent = "Navegador local + CSV";
    if (managerName) managerName.textContent = state.profile.name || "Não definido";
  };

  page.querySelectorAll("[data-progress-metric]").forEach((button) => {
    button.addEventListener("click", () => {
      activeMetric = button.dataset.progressMetric;
      page.querySelectorAll("[data-progress-metric]").forEach((otherButton) => {
        otherButton.classList.remove("bg-white", "dark:bg-primary", "text-primary", "dark:text-white", "shadow-sm");
        otherButton.classList.add("text-slate-500", "dark:text-slate-400");
      });

      button.classList.add("bg-white", "dark:bg-primary", "text-primary", "dark:text-white", "shadow-sm");
      button.classList.remove("text-slate-500", "dark:text-slate-400");
      renderMetric();
    });
  });

  if (saveButton) {
    saveButton.addEventListener("click", () => {
      const profileName = sanitizeProfileName(nameInput?.value);
      const weightValue = roundToTenths(toFiniteNumber(weightInput?.value, NaN));
      const bodyFatValue = roundToTenths(toFiniteNumber(bodyFatInput?.value, NaN));

      if (!Number.isFinite(weightValue) || !Number.isFinite(bodyFatValue)) {
        setStatus("Preencha peso e gordura corporal com números válidos.", "error");
        return;
      }

      updateState((state) => {
        state.profile.name = profileName;
        state.profile.weightKg = weightValue;
        state.profile.bodyFatPct = bodyFatValue;
        return state;
      });

      renderMetric();
      renderManager();
      setStatus("Dados salvos neste navegador.", "success");
    });
  }

  if (exportButton) {
    exportButton.addEventListener("click", () => {
      exportDataAsCsv();
      setStatus("CSV exportado. Você pode abrir o arquivo no Excel.", "success");
    });
  }

  if (importButton && importFileInput) {
    importButton.addEventListener("click", () => {
      importFileInput.click();
    });
  }

  if (importFileInput) {
    importFileInput.addEventListener("change", async () => {
      const [file] = importFileInput.files || [];
      if (!file) return;

      try {
        const content = await file.text();
        importDataFromCsv(content);
        renderMetric();
        renderManager();
        setStatus(`Importação concluída: ${file.name}.`, "success");
      } catch (error) {
        setStatus(error.message || "Não foi possível importar o arquivo.", "error");
      } finally {
        importFileInput.value = "";
      }
    });
  }

  renderMetric();
  renderManager();
}

document.addEventListener("DOMContentLoaded", () => {
  setupWaterWidgets();
  setupWorkoutPage();
  setupNutritionPage();
  setupProgressPage();
});
