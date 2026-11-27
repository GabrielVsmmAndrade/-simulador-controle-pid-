/**
 * Geração dos relatórios em PDF (jsPDF).
 *
 * Dois relatórios:
 *   PdfReport.single(sim)        — uma simulação (configuração, métricas e gráficos)
 *   PdfReport.comparison(sims)   — até 3 simulações da mesma planta lado a lado
 *
 * Os gráficos do PDF são gerados em um canvas fora da tela, com tema claro,
 * porque os gráficos da interface são escuros e ficariam ilegíveis no papel.
 */
(function () {
  const PAGE_W = 210;
  const PAGE_H = 297;
  const M = 16;
  const CONTENT_W = PAGE_W - 2 * M;

  // Tema do papel (claro) e paleta de impressão, mais escura que a da tela
  const INK = [32, 36, 40];
  const INK_SOFT = [110, 118, 125];
  const RULE = [206, 212, 217];
  const HEADER_BG = [27, 31, 35];
  const BOX_BG = [244, 246, 247];
  const PRINT_SERIES = ['#1f9d6b', '#b8791c', '#2f6fb0'];
  const PRINT_CONTROL = '#5b6166';
  const PRINT_REFERENCE = '#b8791c';

  function available() {
    return typeof window.jspdf !== 'undefined' && typeof Chart !== 'undefined';
  }

  function slug(text) {
    return (text || 'simulacao')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'simulacao';
  }

  // ---------- Gráficos em tema claro ----------

  const whiteBackground = {
    id: 'whiteBackground',
    beforeDraw(chart) {
      const ctx = chart.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, chart.width, chart.height);
      ctx.restore();
    },
  };

  function chartImage(datasets, xLabel, yLabel, showLegend) {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 540;

    const axis = {
      title: { display: true, color: '#3a3f45', font: { size: 20 } },
      ticks: { color: '#5b6166', font: { size: 18 } },
      grid: { color: '#e3e6e9' },
      border: { color: '#b9bfc4' },
    };

    const chart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { datasets },
      options: {
        responsive: false,
        animation: false,
        devicePixelRatio: 1,
        layout: { padding: 16 },
        elements: { point: { radius: 0 } },
        scales: {
          x: Object.assign({ type: 'linear' }, axis, { title: Object.assign({}, axis.title, { text: xLabel }) }),
          y: Object.assign({}, axis, { title: Object.assign({}, axis.title, { text: yLabel }) }),
        },
        plugins: {
          legend: {
            display: showLegend !== false,
            labels: { color: '#2a2e33', font: { size: 19 }, boxWidth: 26, padding: 14 },
          },
        },
      },
      plugins: [whiteBackground],
    });

    const image = chart.toBase64Image('image/png', 1);
    chart.destroy();
    return image;
  }

  function points(time, values) {
    return time.map((t, i) => ({ x: t, y: values[i] }));
  }

  function lineDataset(label, time, values, color, dashed) {
    return {
      label,
      data: points(time, values),
      borderColor: color,
      backgroundColor: 'transparent',
      borderWidth: dashed ? 2 : 3,
      borderDash: dashed ? [10, 7] : undefined,
      pointRadius: 0,
    };
  }

  // ---------- Blocos de desenho do PDF ----------

  function header(doc, title, subtitle) {
    doc.setFillColor.apply(doc, HEADER_BG);
    doc.rect(0, 0, PAGE_W, 24, 'F');

    doc.setTextColor(231, 233, 234);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Simulador de Controle PID', M, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(134, 141, 148);
    doc.text(subtitle, M, 18);

    doc.setTextColor(79, 216, 151);
    doc.text(title, PAGE_W - M, 18, { align: 'right' });
  }

  function sectionTitle(doc, text, y) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor.apply(doc, INK);
    doc.text(text, M, y);
    doc.setDrawColor.apply(doc, RULE);
    doc.setLineWidth(0.2);
    doc.line(M, y + 2, M + CONTENT_W, y + 2);
    return y + 8;
  }

  // Lista "rótulo .......... valor" em uma coluna
  function keyValues(doc, items, x, y, width) {
    doc.setFontSize(9);
    items.forEach((item, i) => {
      const lineY = y + i * 5.6;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor.apply(doc, INK_SOFT);
      doc.text(item.label, x, lineY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor.apply(doc, INK);
      doc.text(String(item.value), x + width, lineY, { align: 'right' });
    });
    return y + items.length * 5.6;
  }

  function metricBoxes(doc, metrics, y) {
    const keys = ['overshootPercent', 'riseTime', 'settlingTime', 'steadyStateError'];
    const gap = 2;
    const boxW = (CONTENT_W - gap * 3) / 4;

    keys.forEach((key, i) => {
      const x = M + i * (boxW + gap);
      doc.setFillColor.apply(doc, BOX_BG);
      doc.setDrawColor.apply(doc, RULE);
      doc.setLineWidth(0.2);
      doc.rect(x, y, boxW, 17, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor.apply(doc, INK);
      doc.text(metricText(metrics, key), x + boxW / 2, y + 8, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor.apply(doc, INK_SOFT);
      doc.text(METRIC_LABELS[key], x + boxW / 2, y + 13.5, { align: 'center' });
    });

    return y + 17;
  }

  function footer(doc) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor.apply(doc, INK_SOFT);
    doc.text(
      `Relatório gerado em ${formatDate(new Date().toISOString())} pelo Simulador de Controle PID`,
      PAGE_W / 2,
      PAGE_H - 10,
      { align: 'center' }
    );
  }

  // A fonte padrão do jsPDF não tem expoentes, e eles sumiriam do papel
  // ("m²" viraria "m "). Trocamos por 2/3 antes de escrever.
  function sanitize(text) {
    if (Array.isArray(text)) return text.map(sanitize);
    return String(text).replace(/²/g, '2').replace(/³/g, '3');
  }

  function newDoc() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const write = doc.text.bind(doc);
    doc.text = (text, x, y, options) => write(sanitize(text), x, y, options);
    return doc;
  }

  // ---------- Relatório de uma simulação ----------

  function single(rawSim) {
    if (!available()) throw new Error('Biblioteca de PDF não carregada. Verifique a conexão com a internet.');

    const sim = normalizeSim(rawSim);
    const doc = newDoc();
    const title = sim.name || 'Simulação sem nome';

    header(doc, plantLabel(sim.plant), sim.createdAt ? `Salva em ${formatDate(sim.createdAt)}` : 'Simulação não salva');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor.apply(doc, INK);
    doc.text(title, M, 38);

    let y = sectionTitle(doc, 'Configuração', 50);

    const colW = (CONTENT_W - 12) / 2;
    const plantItems = Object.entries(sim.params).map(([key, value]) => {
      const meta = paramMeta(sim.plant, key);
      return { label: meta.unit ? `${meta.label} (${meta.unit})` : meta.label, value: num(value) };
    });
    const setpointMeta = SETPOINT_META[sim.plant] || { label: 'Setpoint', unit: '' };
    const pidItems = [
      { label: 'KP (Ganho Proporcional)', value: num(sim.pid.kp) },
      { label: 'KI (Ganho Integral)', value: num(sim.pid.ki) },
      { label: 'KD (Ganho Derivativo)', value: num(sim.pid.kd) },
      { label: `${setpointMeta.label} (${setpointMeta.unit})`, value: num(sim.setpoint) },
      { label: 'Duração (s)', value: num(sim.duration) },
    ];

    const leftEnd = keyValues(doc, plantItems, M, y, colW);
    const rightEnd = keyValues(doc, pidItems, M + colW + 12, y, colW);
    y = Math.max(leftEnd, rightEnd) + 6;

    y = sectionTitle(doc, 'Métricas de desempenho', y);
    y = metricBoxes(doc, sim.metrics, y) + 8;

    y = sectionTitle(doc, 'Resposta do sistema', y);
    const responseImage = chartImage(
      [
        lineDataset(outputLabel(sim.plant), sim.time, sim.output, PRINT_SERIES[0], false),
        lineDataset('Setpoint', sim.time, sim.time.map(() => sim.setpoint), PRINT_REFERENCE, true),
      ],
      'Tempo (s)',
      outputLabel(sim.plant)
    );
    doc.addImage(responseImage, 'PNG', M, y, CONTENT_W, 60);
    y += 68;

    y = sectionTitle(doc, 'Sinal de controle', y);
    const controlImage = chartImage(
      [lineDataset('Sinal de controle u(t)', sim.time, sim.control, PRINT_CONTROL, false)],
      'Tempo (s)',
      'Controle u(t)'
    );
    doc.addImage(controlImage, 'PNG', M, y, CONTENT_W, 60);

    footer(doc);
    doc.save(`simulacao-${slug(title)}.pdf`);
  }

  // ---------- Relatório de comparação ----------

  function comparisonTable(doc, sims, y) {
    const labelW = 52;
    const colW = (CONTENT_W - labelW) / sims.length;
    const rowH = 7;
    const setpointMeta = SETPOINT_META[sims[0].plant] || { label: 'Setpoint', unit: '' };

    const rows = [
      { label: 'KP', get: (s) => num(s.pid.kp) },
      { label: 'KI', get: (s) => num(s.pid.ki) },
      { label: 'KD', get: (s) => num(s.pid.kd) },
      { label: `${setpointMeta.label} (${setpointMeta.unit})`, get: (s) => num(s.setpoint) },
      { label: 'Duração (s)', get: (s) => num(s.duration) },
      { label: METRIC_LABELS.overshootPercent, get: (s) => metricText(s.metrics, 'overshootPercent') },
      { label: METRIC_LABELS.riseTime, get: (s) => metricText(s.metrics, 'riseTime') },
      { label: METRIC_LABELS.settlingTime, get: (s) => metricText(s.metrics, 'settlingTime') },
      { label: METRIC_LABELS.steadyStateError, get: (s) => metricText(s.metrics, 'steadyStateError') },
    ];

    // cabeçalho: nome de cada simulação na cor da sua curva
    doc.setFillColor.apply(doc, HEADER_BG);
    doc.rect(M, y, CONTENT_W, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(231, 233, 234);
    doc.text('Parâmetro / métrica', M + 3, y + 6);
    sims.forEach((sim, i) => {
      const x = M + labelW + i * colW;
      const color = PRINT_SERIES[i % PRINT_SERIES.length];
      doc.setTextColor(255, 255, 255);
      doc.text(doc.splitTextToSize(sim.name || `Simulação ${i + 1}`, colW - 6)[0], x + colW / 2, y + 6, {
        align: 'center',
      });
      doc.setFillColor(color);
      doc.rect(x + 2, y + 7.6, colW - 4, 1.1, 'F');
    });
    y += 9;

    rows.forEach((row, index) => {
      if (index % 2 === 1) {
        doc.setFillColor(247, 248, 249);
        doc.rect(M, y, CONTENT_W, rowH, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor.apply(doc, INK_SOFT);
      doc.text(row.label, M + 3, y + 4.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor.apply(doc, INK);
      sims.forEach((sim, i) => {
        doc.text(row.get(sim), M + labelW + i * colW + colW / 2, y + 4.8, { align: 'center' });
      });
      y += rowH;
    });

    doc.setDrawColor.apply(doc, RULE);
    doc.setLineWidth(0.2);
    doc.rect(M, y - rows.length * rowH - 9, CONTENT_W, rows.length * rowH + 9);

    return y;
  }

  function comparison(rawSims) {
    if (!available()) throw new Error('Biblioteca de PDF não carregada. Verifique a conexão com a internet.');

    const sims = rawSims.map(normalizeSim);
    const doc = newDoc();
    const plant = sims[0].plant;

    header(doc, plantLabel(plant), `${sims.length} simulações comparadas`);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor.apply(doc, INK);
    doc.text('Comparação de simulações', M, 38);

    let y = sectionTitle(doc, 'Parâmetros e métricas', 50);
    y = comparisonTable(doc, sims, y) + 8;

    // Resposta: uma curva por simulação + setpoints (um só, se forem iguais)
    const responseSets = sims.map((sim, i) =>
      lineDataset(sim.name || `Simulação ${i + 1}`, sim.time, sim.output, PRINT_SERIES[i % PRINT_SERIES.length], false)
    );
    const uniqueSetpoints = Array.from(new Set(sims.map((s) => s.setpoint)));
    if (uniqueSetpoints.length === 1) {
      const sim = sims[0];
      responseSets.push(
        lineDataset('Setpoint', sim.time, sim.time.map(() => sim.setpoint), PRINT_REFERENCE, true)
      );
    } else {
      sims.forEach((sim, i) => {
        responseSets.push(
          lineDataset(
            `Setpoint ${i + 1}`,
            sim.time,
            sim.time.map(() => sim.setpoint),
            PRINT_SERIES[i % PRINT_SERIES.length],
            true
          )
        );
      });
    }

    y = sectionTitle(doc, 'Resposta do sistema', y);
    doc.addImage(chartImage(responseSets, 'Tempo (s)', outputLabel(plant)), 'PNG', M, y, CONTENT_W, 58);
    y += 66;

    y = sectionTitle(doc, 'Sinal de controle', y);
    const controlSets = sims.map((sim, i) =>
      lineDataset(sim.name || `Simulação ${i + 1}`, sim.time, sim.control, PRINT_SERIES[i % PRINT_SERIES.length], false)
    );
    doc.addImage(chartImage(controlSets, 'Tempo (s)', 'Controle u(t)'), 'PNG', M, y, CONTENT_W, 58);

    footer(doc);
    doc.save(`comparacao-${slug(plantLabel(plant))}.pdf`);
  }

  window.PdfReport = { single, comparison, available, PRINT_SERIES };
})();
