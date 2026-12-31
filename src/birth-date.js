// A typed date instead of the browser's calendar: birthdays are known, not browsed.
const fields = [
  ['year', '년', 4],
  ['month', '월', 2],
  ['day', '일', 2],
];

/** Joins loose parts such as 1995, 3, 7 into 1995-03-07. */
export const joinDate = (year, month, day) =>
  [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');

/** Why a typed date cannot be used, and which field to fix. Null when it exists. */
export function dateFault(year, month, day) {
  if (year.length !== 4) return { field: 0, text: '연도를 네 자리로 입력해 주세요.' };
  if (!month) return { field: 1, text: '몇 월인지 입력해 주세요.' };
  if (+month < 1 || +month > 12) return { field: 1, text: '월은 1부터 12까지 입력해 주세요.' };
  if (!day) return { field: 2, text: '며칠인지 입력해 주세요.' };
  if (+day < 1) return { field: 2, text: '일은 1부터 입력해 주세요.' };
  if (+day > new Date(Date.UTC(+year, +month, 0)).getUTCDate())
    return { field: 2, text: +year + '년 ' + +month + '월에는 ' + +day + '일이 없습니다.' };
  return null;
}

const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

export function dateForm({
  check,
  submit,
  years,
  ask = '언제 태어났나요?',
  action = '그날로 떠나기',
  hints = ['1995', '03', '12'],
  note: quiet = '입력한 날짜는 저장하거나 전송하지 않습니다.',
  wrong = '1905년부터 오늘까지의 날짜를 입력해 주세요.',
  tail,
  promise = '',
}) {
  const form = document.createElement('form');
  form.className = 'birth-form';
  form.noValidate = true;
  form.innerHTML = `<h3 id="birth-ask">${ask}</h3>${promise && `<p class="promise">${promise}</p>`}
    <div class="digits" role="group" aria-labelledby="birth-ask">${fields
      .map(
        ([id, unit, size], i) => `<label class="${id}"><input id="birth-${id}" inputmode="numeric" pattern="[0-9]*"
          autocomplete="off" data-1p-ignore data-lpignore="true" placeholder="${hints[i]}" maxlength="${size}" aria-label="${unit}"><span aria-hidden="true">${unit}</span></label>`,
      )
      .join('')}</div>
    <button>${action}</button>
    <p role="status"></p>`;
  const inputs = [...form.querySelectorAll('input')],
    status = form.querySelector('[role=status]');
  status.textContent = quiet;
  const value = () => (inputs[0].value.length === 4 && inputs[1].value && inputs[2].value ? joinDate(...parts()) : '');
  const parts = () => inputs.map((i) => i.value);
  // A real date outside the allowed years points at the year, otherwise the month.
  const fault = () => dateFault(...parts()) ?? { field: +inputs[0].value >= years[0] && +inputs[0].value <= years[1] ? 1 : 0, text: wrong };
  // No further digit could belong in this field.
  const full = (i) => inputs[i].value.length === inputs[i].maxLength || (i > 0 && +inputs[i].value > (i === 1 ? 1 : 3));
  const refresh = () => {
    const ms = check(value());
    form.classList.toggle('ready', ms !== null);
    const mistaken = ms === null && inputs.every((_, i) => full(i));
    status.classList.toggle('wrong', mistaken);
    if (ms === null) return void (status.textContent = mistaken ? fault().text : quiet);
    const ending = tail ?? (value() === today() ? '입니다.' : '이었습니다.');
    status.textContent = new Date(ms).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'long' }) + ending + ' ' + quiet;
  };
  const fill = (digits) => {
    inputs[0].value = digits.slice(0, 4);
    inputs[1].value = digits.slice(4, 6);
    inputs[2].value = digits.slice(6, 8);
    inputs[2].focus();
    refresh();
  };
  const step = (index, by) => {
    const limits = [years, [1, 12], [1, 31]][index],
      input = inputs[index],
      from = input.value ? +input.value : +input.placeholder - by;
    input.value = String(Math.min(limits[1], Math.max(limits[0], from + by))).padStart(index ? 2 : 4, '0');
    refresh();
  };
  inputs.forEach((input, i) => {
    input.onfocus = () => input.select();
    // Typing into a full field starts it again instead of being refused.
    input.addEventListener('beforeinput', (e) => {
      if (/\d/.test(e.data || '') && input.value.length >= input.maxLength && input.selectionStart === input.selectionEnd) input.value = '';
    });
    input.oninput = () => {
      input.value = input.value.replace(/\D/g, '');
      if (full(i) && inputs[i + 1]) inputs[i + 1].focus();
      refresh();
    };
    input.onkeydown = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        step(i, e.key === 'ArrowUp' ? 1 : -1);
      } else if (e.key === 'Backspace' && !input.value && i) {
        e.preventDefault();
        inputs[i - 1].focus();
      } else if (/^[./ -]$/.test(e.key)) {
        e.preventDefault();
        if (input.value) inputs[i + 1]?.focus();
      }
    };
    input.onpaste = (e) => {
      const pasted = e.clipboardData.getData('text').match(/\d+/g) || [];
      const digits = pasted.length === 3 ? joinDate(...pasted).replace(/\D/g, '') : pasted.join('');
      if (digits.length !== 8) return;
      e.preventDefault();
      fill(digits);
    };
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    const ms = check(value());
    if (ms !== null) {
      document.activeElement?.blur();
      return submit(ms);
    }
    status.classList.add('wrong');
    const { field, text } = fault();
    status.textContent = text;
    inputs[field].focus();
  };
  return {
    form,
    // Touch screens would cover the scene with a keyboard straight away.
    focus: () => matchMedia('(hover: hover)').matches && inputs[0].focus(),
  };
}
