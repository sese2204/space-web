// A typed date instead of the browser's calendar: birthdays are known, not browsed.
const fields = [
  ['year', '년', 4],
  ['month', '월', 2],
  ['day', '일', 2],
];

/** Joins loose parts such as 1995, 3, 7 into 1995-03-07. */
export const joinDate = (year, month, day) =>
  [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');

export function dateForm({
  check,
  submit,
  years,
  ask = '언제 태어났나요?',
  action = '그날로 떠나기',
  hints = ['1995', '03', '12'],
  note: quiet = '입력한 날짜는 저장하거나 전송하지 않습니다.',
  wrong = '1905년부터 오늘까지의 날짜를 입력해 주세요.',
  tail = '이었습니다.',
}) {
  const form = document.createElement('form');
  form.className = 'birth-form';
  form.noValidate = true;
  form.innerHTML = `<h3 id="birth-ask">${ask}</h3>
    <div class="digits" role="group" aria-labelledby="birth-ask">${fields
      .map(
        ([id, unit, size], i) => `<label class="${id}"><input id="birth-${id}" inputmode="numeric" pattern="[0-9]*"
          autocomplete="off" data-1p-ignore data-lpignore="true" placeholder="${hints[i]}" maxlength="${size}" aria-label="${unit}"><span aria-hidden="true">${unit}</span></label>`,
      )
      .join('')}</div>
    <button>${action}</button>
    <p role="status"></p>`;
  const inputs = [...form.querySelectorAll('input')],
    status = form.querySelector('p');
  status.textContent = quiet;
  const value = () => (inputs[0].value.length === 4 && inputs[1].value && inputs[2].value ? joinDate(...inputs.map((i) => i.value)) : '');
  const refresh = () => {
    const ms = check(value());
    form.classList.toggle('ready', ms !== null);
    status.classList.remove('wrong');
    status.textContent =
      ms === null ? quiet : new Date(ms).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'long' }) + tail + ' ' + quiet;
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
      // Move on once no further digit could belong here.
      const full = input.value.length === input.maxLength || (i && +input.value > (i === 1 ? 1 : 3));
      if (full && inputs[i + 1]) inputs[i + 1].focus();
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
      const parts = e.clipboardData.getData('text').match(/\d+/g) || [];
      const digits = parts.length === 3 ? joinDate(...parts).replace(/\D/g, '') : parts.join('');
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
    status.textContent = wrong;
    (inputs.find((i) => !i.value) || inputs[0]).focus();
  };
  return {
    form,
    // Touch screens would cover the scene with a keyboard straight away.
    focus: () => matchMedia('(hover: hover)').matches && inputs[0].focus(),
  };
}
