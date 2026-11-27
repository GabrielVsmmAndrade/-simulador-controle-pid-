requireAuth();

// Mesma ordem de cores usada no relatório em PDF, para a curva verde do
// gráfico corresponder à primeira coluna da tabela também no papel.
const SERIES_COLORS = ['#4fd897', '#e3a94a', '#6fa8ff'];
const MAX_COMPARE = 3;

let summaries = [];          // lista resumida vinda de GET /simulation/history
let plantsData = {};         // limites de controle (para a animação)
const detailCache = new Map();
let selectedIds = [];

let detailSim = null;
let comparedSims = [];
let detailAnimation = null;
let detailResponseChart = null;
let detailControlChart = null;
let compareResponseChart = null;
let compareControlChart = null;
let pendingDelete = null;

const errorEl = document.getElementById('history-error');

function showError(message) {
  errorEl.textContent = message || '';
}

// ---------- Carregamento ----------

async function init() {
  try {
    const [plants, list] = await Promise.all([
      apiRequest('/simulation/plants'),
      apiRequest('/simulation/history'),
    ]);
    plants.forEach((p) => { plantsData[p.key] = p; });
    summaries = list;
    renderTable();
  } catch (err) {
    showError(err.message);
    document.getElementById('history-empty').textContent = 'Não foi possível carregar o histórico.';
  }
}

async function getDetail(id) {
  if (detailCache.has(id)) return detailCache.get(id);
  const sim = normalizeSim(await apiRequest(`/simulation/history/${id}`));
  detailCache.set(id, sim);
  return sim;
}

// ---------- Tabela ----------

function renderTable() {
  const empty = document.getElementById('history-empty');
  const scroll = document.getElementById('table-scroll');
  const rows = document.getElementById('history-rows');

  if (!summaries.length) {
    empty.textContent = 'Nenhuma simulação salva ainda. Rode uma simulação e use o botão "Salvar simulação".';
    empty.hidden = false;
    scroll.hidden = true;
    return;
  }

  empty.hidden = true;
  scroll.hidden = false;

  rows.innerHTML = summaries
    .map((sim) => {
      const metrics = sim.metrics || {};
      return `
      <tr data-id="${sim._id}">
        <td class="col-check">
          <input type="checkbox" class="row-check" data-id="${sim._id}" aria-label="Selecionar ${escapeHtml(sim.name)}">
        </td>
        <td class="col-name"><span class="name-cell" title="${escapeHtml(sim.name)}">${
          escapeHtml(sim.name) || '<span class="muted">sem nome</span>'
        }</span></td>
        <td>${plantLabel(sim.plantType)}</td>
        <td class="num mono">${num(sim.setpoint)}</td>
        <td class="num mono">${metricText(metrics, 'overshootPercent')}</td>
        <td class="num mono">${metricText(metrics, 'riseTime')}</td>
        <td class="num mono">${metricText(metrics, 'settlingTime')}</td>
        <td class="num mono">${metricText(metrics, 'steadyStateError')}</td>
        <td class="muted">${formatDate(sim.createdAt)}</td>
        <td class="col-actions">
          <button type="button" class="link-btn" data-action="view">Rever</button>
          <button type="button" class="link-btn" data-action="pdf">PDF</button>
          <button type="button" class="link-btn danger-link" data-action="delete">Excluir</button>
        </td>
      </tr>`;
    })
    .join('');

  updateSelectionUI();
}

document.getElementById('history-rows').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('tr').dataset.id;

  showError('');
  try {
    if (button.dataset.action === 'view') await openDetail(id);
    if (button.dataset.action === 'pdf') PdfReport.single(await getDetail(id));
    if (button.dataset.action === 'delete') askDelete(id);
  } catch (err) {
    showError(err.message);
  }
});

// ---------- Seleção para comparação ----------

document.getElementById('history-rows').addEventListener('change', (event) => {
  const check = event.target.closest('.row-check');
  if (!check) return;

  if (check.checked) selectedIds.push(check.dataset.id);
  else selectedIds = selectedIds.filter((id) => id !== check.dataset.id);

  updateSelectionUI();
});

function plantOf(id) {
  const sim = summaries.find((s) => s._id === id);
  return sim ? sim.plantType : null;
}

function updateSelectionUI() {
  const count = selectedIds.length;
  const plant = count ? plantOf(selectedIds[0]) : null;

  document.querySelectorAll('.row-check').forEach((check) => {
    const checked = selectedIds.includes(check.dataset.id);
    check.checked = checked;
    // Só faz sentido comparar simulações da mesma planta (mesma unidade no eixo Y)
    const blocked = !checked && count > 0 && (count >= MAX_COMPARE || plantOf(check.dataset.id) !== plant);
    check.disabled = blocked;
    check.closest('tr').classList.toggle('row-blocked', blocked);
  });

  const compareBtn = document.getElementById('compare-btn');
  compareBtn.textContent = `Comparar selecionadas (${count})`;
  compareBtn.disabled = count < 2;
  document.getElementById('clear-selection').disabled = count === 0;

  const note = document.getElementById('selection-note');
  if (count === 0) note.textContent = '';
  else if (count === 1) note.textContent = `Selecione mais uma simulação de ${plantLabel(plant)} para comparar.`;
  else note.textContent = `${count} de ${MAX_COMPARE} · ${plantLabel(plant)}`;
}

document.getElementById('clear-selection').addEventListener('click', () => {
  selectedIds = [];
  updateSelectionUI();
  closeCompare();
});

// ---------- Painel de detalhe ----------

async function openDetail(id) {
  const sim = await getDetail(id);
  detailSim = sim;

  document.getElementById('detail-name').textContent = sim.name || 'Simulação sem nome';
  document.getElementById('detail-sub').textContent =
    `${plantLabel(sim.plant)} · setpoint ${num(sim.setpoint)} ${outputUnit(sim.plant)} · salva em ${formatDate(sim.createdAt)}`;

  const panel = document.getElementById('detail-panel');
  panel.hidden = false;

  const yLabel = outputLabel(sim.plant);

  if (detailResponseChart) detailResponseChart.destroy();
  detailResponseChart = new Chart(document.getElementById('detail-response'), {
    type: 'line',
    data: {
      labels: sim.time,
      datasets: [
        { label: yLabel, data: sim.output, borderColor: '#4fd897', borderWidth: 1.5, pointRadius: 0 },
        {
          label: 'Setpoint',
          data: sim.time.map(() => sim.setpoint),
          borderColor: '#e3a94a',
          borderDash: [6, 4],
          borderWidth: 1,
          pointRadius: 0,
        },
      ],
    },
    options: chartOptions('Tempo (s)', yLabel),
  });

  if (detailControlChart) detailControlChart.destroy();
  detailControlChart = new Chart(document.getElementById('detail-control'), {
    type: 'line',
    data: {
      labels: sim.time,
      datasets: [
        { label: 'Sinal de controle', data: sim.control, borderColor: '#aeb4ba', borderWidth: 1.5, pointRadius: 0 },
      ],
    },
    options: chartOptions('Tempo (s)', 'Controle u(t)'),
  });

  document.getElementById('detail-metrics').innerHTML = metricsGridHtml(sim.metrics);

  if (!detailAnimation) {
    detailAnimation = new PlantAnimation({
      canvas: document.getElementById('plant-canvas'),
      playBtn: document.getElementById('anim-play'),
      restartBtn: document.getElementById('anim-restart'),
      slider: document.getElementById('anim-slider'),
      readout: document.getElementById('anim-time'),
    });
  }
  const plant = plantsData[sim.plant];
  detailAnimation.load(sim, plant && plant.controlLimits);

  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeDetail() {
  if (detailAnimation) detailAnimation.stop();
  detailSim = null;
  document.getElementById('detail-panel').hidden = true;
}

document.getElementById('detail-close').addEventListener('click', closeDetail);

document.getElementById('detail-pdf').addEventListener('click', () => {
  if (!detailSim) return;
  try {
    PdfReport.single(detailSim);
  } catch (err) {
    showError(err.message);
  }
});

// ---------- Painel de comparação ----------

function setpointDatasets(sims) {
  const unique = Array.from(new Set(sims.map((s) => s.setpoint)));
  if (unique.length === 1) {
    const sim = sims[0];
    return [
      {
        label: 'Setpoint',
        data: sim.time.map((t) => ({ x: t, y: sim.setpoint })),
        borderColor: '#e3a94a',
        borderDash: [6, 4],
        borderWidth: 1,
        pointRadius: 0,
      },
    ];
  }
  return sims.map((sim, i) => ({
    label: `Setpoint ${i + 1}`,
    data: sim.time.map((t) => ({ x: t, y: sim.setpoint })),
    borderColor: SERIES_COLORS[i % SERIES_COLORS.length],
    borderDash: [6, 4],
    borderWidth: 1,
    pointRadius: 0,
  }));
}

function seriesDataset(sim, index, values) {
  return {
    label: sim.name || `Simulação ${index + 1}`,
    data: sim.time.map((t, i) => ({ x: t, y: values[i] })),
    borderColor: SERIES_COLORS[index % SERIES_COLORS.length],
    borderWidth: 1.5,
    pointRadius: 0,
  };
}

async function openCompare() {
  comparedSims = await Promise.all(selectedIds.map(getDetail));
  const plant = comparedSims[0].plant;

  document.getElementById('compare-sub').textContent =
    `${plantLabel(plant)} · ${comparedSims.length} simulações sobrepostas`;

  const panel = document.getElementById('compare-panel');
  panel.hidden = false;

  const yLabel = outputLabel(plant);

  if (compareResponseChart) compareResponseChart.destroy();
  compareResponseChart = new Chart(document.getElementById('compare-response'), {
    type: 'line',
    data: {
      datasets: comparedSims
        .map((sim, i) => seriesDataset(sim, i, sim.output))
        .concat(setpointDatasets(comparedSims)),
    },
    options: chartOptions('Tempo (s)', yLabel),
  });

  if (compareControlChart) compareControlChart.destroy();
  compareControlChart = new Chart(document.getElementById('compare-control'), {
    type: 'line',
    data: { datasets: comparedSims.map((sim, i) => seriesDataset(sim, i, sim.control)) },
    options: chartOptions('Tempo (s)', 'Controle u(t)'),
  });

  renderCompareTable(comparedSims);
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderCompareTable(sims) {
  const setpointMeta = SETPOINT_META[sims[0].plant] || { label: 'Setpoint', unit: '' };
  const rows = [
    { label: 'KP (Ganho Proporcional)', get: (s) => num(s.pid.kp) },
    { label: 'KI (Ganho Integral)', get: (s) => num(s.pid.ki) },
    { label: 'KD (Ganho Derivativo)', get: (s) => num(s.pid.kd) },
    { label: `${setpointMeta.label} (${setpointMeta.unit})`, get: (s) => num(s.setpoint) },
    { label: 'Duração (s)', get: (s) => num(s.duration) },
    { label: METRIC_LABELS.overshootPercent, get: (s) => metricText(s.metrics, 'overshootPercent') },
    { label: METRIC_LABELS.riseTime, get: (s) => metricText(s.metrics, 'riseTime') },
    { label: METRIC_LABELS.settlingTime, get: (s) => metricText(s.metrics, 'settlingTime') },
    { label: METRIC_LABELS.steadyStateError, get: (s) => metricText(s.metrics, 'steadyStateError') },
  ];

  const head = sims
    .map(
      (sim, i) =>
        `<th class="num"><span class="series-dot" style="background:${SERIES_COLORS[i % SERIES_COLORS.length]}"></span>${
          escapeHtml(sim.name) || `Simulação ${i + 1}`
        }</th>`
    )
    .join('');

  const body = rows
    .map(
      (row) =>
        `<tr><td class="row-label">${row.label}</td>${sims
          .map((sim) => `<td class="num mono">${row.get(sim)}</td>`)
          .join('')}</tr>`
    )
    .join('');

  document.getElementById('compare-table').innerHTML =
    `<thead><tr><th>Parâmetro / métrica</th>${head}</tr></thead><tbody>${body}</tbody>`;
}

function closeCompare() {
  comparedSims = [];
  document.getElementById('compare-panel').hidden = true;
}

document.getElementById('compare-btn').addEventListener('click', async () => {
  showError('');
  try {
    await openCompare();
  } catch (err) {
    showError(err.message);
  }
});

document.getElementById('compare-close').addEventListener('click', closeCompare);

document.getElementById('compare-pdf').addEventListener('click', () => {
  if (!comparedSims.length) return;
  try {
    PdfReport.comparison(comparedSims);
  } catch (err) {
    showError(err.message);
  }
});

// ---------- Exclusão ----------

const deleteDialog = document.getElementById('delete-dialog');

function askDelete(id) {
  const sim = summaries.find((s) => s._id === id);
  pendingDelete = id;
  document.getElementById('delete-error').textContent = '';
  document.getElementById('delete-text').textContent =
    `"${(sim && sim.name) || 'Simulação sem nome'}" será removida do histórico. Esta ação não pode ser desfeita.`;
  deleteDialog.showModal();
}

document.getElementById('delete-cancel').addEventListener('click', () => deleteDialog.close());

document.getElementById('delete-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const confirmBtn = document.getElementById('delete-confirm');
  confirmBtn.disabled = true;

  try {
    await apiRequest(`/simulation/history/${pendingDelete}`, { method: 'DELETE' });

    summaries = summaries.filter((s) => s._id !== pendingDelete);
    selectedIds = selectedIds.filter((id) => id !== pendingDelete);
    detailCache.delete(pendingDelete);
    if (detailSim && detailSim.id === pendingDelete) closeDetail();
    if (comparedSims.some((s) => s.id === pendingDelete)) closeCompare();

    deleteDialog.close();
    renderTable();
  } catch (err) {
    document.getElementById('delete-error').textContent = err.message;
  } finally {
    confirmBtn.disabled = false;
    pendingDelete = null;
  }
});

// ---------- Inicialização ----------

init();
