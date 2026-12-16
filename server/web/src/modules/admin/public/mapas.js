/*
 * Página Mapas: escolha da área em listas encadeadas (planeta ou continente → país → região ou estado),
 * tamanho e aviso antes de baixar, e acompanhamento do trabalho em andamento. Tudo montado com
 * createElement e textContent, sem montar HTML a partir de texto, por causa da política de segurança do painel.
 */
(function () {
  'use strict';

  var form = document.getElementById('mapas-form');
  var niveis = document.getElementById('mapas-niveis');
  var campoArea = document.getElementById('mapas-area');
  var tipo = document.getElementById('mapas-tipo');
  var botao = document.getElementById('mapas-baixar');
  var infoTamanho = document.getElementById('mapas-tamanho');
  var alerta = document.getElementById('mapas-alerta');
  var filhos = {};
  var porId = {};
  var ultimoTamanho = null;
  var GB = 1024 * 1024 * 1024;

  function nome(a) { return a.nome; }

  function opcao(valor, texto) {
    var o = document.createElement('option');
    o.value = valor;
    o.textContent = texto;
    return o;
  }

  // Rótulo de cada nível da área; os estados do Brasil ficam no quarto nível (abaixo da região)
  var ROTULOS = ['大洲', '国家', '地区', '州 / UF'];

  function areaEscolhida() {
    var selects = niveis.querySelectorAll('select');
    for (var i = selects.length - 1; i >= 0; i -= 1) if (selects[i].value) return selects[i].value;
    return '';
  }

  function nivel(pai, profundidade) {
    var lista = (filhos[pai || ''] || []).slice().sort(function (a, b) { return nome(a).localeCompare(nome(b), 'pt-BR'); });
    if (!lista.length) return;
    var campo = document.createElement('div');
    campo.className = 'mapas-nivel';
    var rotulo = document.createElement('label');
    rotulo.className = 'form-label';
    rotulo.htmlFor = 'mapas-nivel-' + profundidade;
    rotulo.textContent = ROTULOS[profundidade] || '子区域';
    var s = document.createElement('select');
    s.className = 'form-select';
    s.id = 'mapas-nivel-' + profundidade;
    // No primeiro nível é preciso escolher; abaixo, "Todos" fica com a área inteira do nível de cima
    s.appendChild(opcao('', profundidade === 0 ? '请选择…' : '全部'));
    lista.forEach(function (a) { s.appendChild(opcao(a.id, a.nome)); });
    s.addEventListener('change', function () {
      var campos = Array.prototype.slice.call(niveis.querySelectorAll('.mapas-nivel'));
      campos.slice(campos.indexOf(campo) + 1).forEach(function (el) { el.remove(); });
      if (s.value) nivel(s.value, profundidade + 1);
      escolher();
    });
    campo.append(rotulo, s);
    niveis.appendChild(campo);
  }

  function mostrarTamanho() {
    alerta.hidden = true;
    infoTamanho.textContent = '';
    var d = ultimoTamanho;
    if (!d || d.area !== campoArea.value) return;
    var grande = d.area === 'planeta' || (d.bytesPbf && d.bytesPbf > 3 * GB);
    if (tipo.value === 'encaixe') {
      if (!d.pbfTxt) infoTamanho.textContent = '暂时无法获知此区域的大小。';
      else if (d.recorte && d.estimado) {
        var medido = /^\d{4}-\d{2}-\d{2}$/.test(d.medidoEm || '') ? '（州的部分区域，测量于 ' + d.medidoEm.split('-').reverse().join('/') + '）' : '';
        infoTamanho.textContent = '下载：' + d.pbfTxt + '（整个地区；随后裁剪出州，约 ' + d.estadoTxt + '）。完成后：磁盘约 ' + d.discoTxt + '，内存约 ' + d.memoriaTxt + medido + '。';
      } else if (d.recorte) {
        infoTamanho.textContent = '下载：' + d.pbfTxt + '（整个地区；随后裁剪出州）。完成后最多占用磁盘约 ' + d.discoTxt + '，内存约 ' + d.memoriaTxt + '（地区数据）。';
      } else {
        infoTamanho.textContent = '下载：' + d.pbfTxt + '。完成后：磁盘约 ' + d.discoTxt + '，内存约 ' + d.memoriaTxt + '。';
      }
    } else if (d.baseCalculando) {
      infoTamanho.textContent = '正在计算此区域基础地图的大小（国家或大洲最多需要一分钟）…';
    } else if (d.baseTxt) {
      infoTamanho.textContent = '基础地图：磁盘约 ' + d.baseTxt + (d.recorte ? '，按州界裁剪。' : '，按区域矩形裁剪。');
    } else {
      infoTamanho.textContent = d.area === 'planeta'
        ? '全球基础地图：磁盘占用超过 100 GB。'
        : '暂时无法计算基础地图的大小；一个州通常占用数十到数百 MB。';
    }
    if (grande) {
      alerta.hidden = false;
      alerta.textContent = d.area === 'planeta'
        ? '整个地球：需要数百 GB 磁盘，道路匹配还需数百 GB 内存，并耗时数小时。建议只下载车辆行驶所在的区域。'
        : '区域较大：下载前请检查服务器的磁盘空间和内存。如有可能，请选择较小的区域。';
    }
  }

  // O tamanho do mapa base de um país ou continente é simulado em segundo plano (10 s a 1 min): enquanto isso
  // a página mostra "calculando" e pergunta de novo a cada 5 s, se a área escolhida ainda for a mesma.
  function consultar(area, tentativa) {
    fetch('/admin/mapas/tamanho.json?area=' + encodeURIComponent(area), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (campoArea.value !== area) return;
        ultimoTamanho = d;
        mostrarTamanho();
        if (d && d.baseCalculando && tentativa < 24) setTimeout(function () { if (campoArea.value === area) consultar(area, tentativa + 1); }, 5000);
      })
      .catch(function () { if (campoArea.value === area) infoTamanho.textContent = ''; });
  }

  function escolher() {
    var area = areaEscolhida();
    campoArea.value = area;
    botao.disabled = !area;
    ultimoTamanho = null;
    mostrarTamanho();
    if (!area) return;
    var a = porId[area];
    form.dataset.confirm = '下载“' + (a ? a.nome : area) + '”的' + (tipo.value === 'base' ? '基础地图' : '道路匹配') + '？根据大小可能需要数分钟到数小时。在新地图完成之前，当前地图仍可继续使用。';
    infoTamanho.textContent = '正在查询大小…';
    consultar(area, 0);
  }

  if (form) {
    tipo.addEventListener('change', escolher);
    fetch('/admin/mapas/catalogo.json', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) {
        (d.areas || []).forEach(function (a) {
          porId[a.id] = a;
          var pai = a.pai || '';
          (filhos[pai] = filhos[pai] || []).push(a);
        });
        document.getElementById('mapas-carregando').remove();
        nivel('', 0);
      })
      .catch(function () {
        document.getElementById('mapas-carregando').textContent = '暂时无法加载区域目录。请尝试重新加载页面。';
      });
  }

  // ---------- Trabalho em andamento ----------
  var cartao = document.getElementById('mapas-trabalho');
  if (!cartao) return;
  var badge = document.getElementById('mapas-trabalho-badge');
  var fase = document.getElementById('mapas-trabalho-fase');
  var barra = document.getElementById('mapas-trabalho-barra');
  var preenchimento = document.getElementById('mapas-trabalho-barra-fill');
  var erro = document.getElementById('mapas-trabalho-erro');
  var registro = document.getElementById('mapas-trabalho-registro');
  var andando = !cartao.hidden && badge.textContent.trim() === '进行中';

  function atualizar() {
    fetch('/admin/mapas/estado.json', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var t = d && d.trabalho;
        if (!t) return;
        cartao.hidden = false;
        fase.textContent = t.fase;
        registro.textContent = (t.registro || []).join('\n');
        var pct = typeof t.progresso === 'number' ? Math.round(t.progresso * 100) : null;
        barra.hidden = pct === null;
        if (pct !== null) {
          barra.setAttribute('aria-valuenow', String(pct));
          preenchimento.style.width = pct + '%';
        }
        if (t.fim) {
          badge.textContent = t.erro ? '失败' : '已完成';
          erro.hidden = !t.erro;
          erro.textContent = t.erro || '';
          window.setTimeout(function () { window.location.reload(); }, 1500);
          return;
        }
        window.setTimeout(atualizar, 3000);
      })
      .catch(function () { window.setTimeout(atualizar, 6000); });
  }
  if (andando) window.setTimeout(atualizar, 2000);
}());
