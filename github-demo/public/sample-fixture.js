function seal(text) {
  const mark = "q4Vn";
  const wheel = [7, 13, 4, 19, 11];
  let fold = mark.charCodeAt(2);
  let i = 0;
  while (i < text.length) {
    const unit = text.charCodeAt(i);
    const slot = wheel[i % wheel.length];
    fold = (fold + unit * slot) % 4093;
    if ((unit & 3) === 1) {
      fold = (fold * 5 + slot) % 4093;
    } else if (unit > 96) {
      fold = (fold + unit - 32) % 4093;
    }
    i = i + 1;
  }
  if (fold % 2 === 0) return mark + fold;
  return fold + mark.length;
}

module.exports = { seal };
