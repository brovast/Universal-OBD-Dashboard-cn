/* Validação no navegador, para avisar antes do envio. O servidor continua validando tudo. */
(function ($) {
  'use strict';

  $.extend($.validator.messages, {
    required: '必填项。',
    email: '请输入有效的邮箱。',
    equalTo: '两个字段不一致。',
    minlength: $.validator.format('请至少输入 {0} 个字符。'),
    maxlength: $.validator.format('请最多输入 {0} 个字符。'),
  });

  function tooRepetitive(value) {
    return new Set(value.toLowerCase()).size < 5;
  }

  $.validator.addMethod('username', function (value, element) {
    return this.optional(element) || /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value.trim().toLowerCase());
  }, '请使用 3 到 32 个字符：字母、数字、点、_ 或 -。');

  $.validator.addMethod('strongpassword', function (value, element) {
    return this.optional(element) || (Array.from(value).length >= 15 && !tooRepetitive(value));
  }, '请至少使用 15 个字符，且不要总是重复同样的字符。');

  $.validator.addMethod('notusername', function (value, element, source) {
    var username = String($(source).val() || $(source).text() || '').trim().toLowerCase();
    return this.optional(element) || !username || !value.toLowerCase().includes(username);
  }, '密码不能包含用户名。');

  $('form[data-validate]').each(function () {
    var form = $(this);
    var validator = form.validate({
      errorElement: 'div',
      errorClass: 'invalid-feedback d-block',
      highlight: function (element) { $(element).addClass('is-invalid'); },
      unhighlight: function (element) { $(element).removeClass('is-invalid'); },
      errorPlacement: function (error, element) {
        var group = element.closest('.input-group');
        error.insertAfter(group.length ? group : element);
      },
    });
    // Colar ou usar o preenchimento automático não gera tecla. Sem isso, a mensagem só some ao
    // sair do campo, o botão muda de lugar nesse instante e o clique cai fora dele.
    form.on('input change', 'input', function () {
      if (this.classList.contains('is-invalid')) validator.element(this);
    });
  });

  // ---------- Força da senha ----------

  var LEVELS = [
    { max: 39, label: '弱', bar: 'text-bg-danger' },
    { max: 59, label: '一般', bar: 'text-bg-warning' },
    { max: 84, label: '良好', bar: 'text-bg-info' },
    { max: 100, label: '强', bar: 'text-bg-success' },
  ];

  function evaluate(value) {
    var length = Array.from(value).length;
    var rules = {
      length: length >= 15,
      varied: value.length > 0 && !tooRepetitive(value),
      long: length >= 20,
      mixed: /[a-z]/.test(value) && /[A-Z]/.test(value),
      digit: /[0-9]/.test(value),
      symbol: /[^A-Za-z0-9]/.test(value),
    };
    var score = Math.min(length, 15) * 3;
    ['long', 'mixed', 'digit', 'symbol'].forEach(function (name) {
      if (rules[name]) score += 14;
    });
    // Sem os dois requisitos obrigatórios, nunca passa de "Fraca".
    if (!rules.length || !rules.varied) score = Math.min(score, 39);
    return { rules: rules, score: Math.min(score, 100) };
  }

  $('[data-password-meter]').each(function () {
    var meter = $(this);
    var input = $('#' + meter.attr('data-password-meter'));
    var bar = meter.find('[data-meter-bar]');
    var progress = meter.find('.progress');
    var label = meter.find('[data-meter-label]');

    input.on('input', function () {
      var value = input.val();
      meter.prop('hidden', value.length === 0);
      var result = evaluate(value);
      var level = LEVELS.find(function (l) { return result.score <= l.max; });
      bar.css('width', result.score + '%').removeClass('text-bg-danger text-bg-warning text-bg-info text-bg-success').addClass(level.bar);
      progress.attr('aria-valuenow', result.score);
      label.text('密码强度：' + level.label);
      Object.keys(result.rules).forEach(function (name) {
        var item = meter.find('[data-rule="' + name + '"]');
        item.toggleClass('rule-ok', result.rules[name]);
        item.find('i').toggleClass('fa-circle fa-2xs', !result.rules[name]).toggleClass('fa-circle-check', result.rules[name]);
      });
    });
  });
}(window.jQuery));
