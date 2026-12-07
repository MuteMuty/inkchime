// Every <img> has alt text (an empty alt only with aria-hidden="true", so a
// decorative image is hidden on purpose) and width and height, so the page
// doesn't jump as images load.

export default {
  id: 'images',
  run({ pages }) {
    const findings = [];
    for (const { file, tags } of pages) {
      for (const { name, attrs } of tags) {
        if (name !== 'img') continue;
        const which = attrs.src ?? attrs.srcset ?? '(no src)';
        const say = (problem) => findings.push({ file, message: `<img> ${which} ${problem}` });
        if (!Object.hasOwn(attrs, 'alt')) say('has no alt');
        else if (attrs.alt.trim() === '' && attrs['aria-hidden'] !== 'true') say('has alt="" but no aria-hidden="true"');
        for (const size of ['width', 'height']) if (!attrs[size]?.trim()) say(`has no ${size}`);
      }
    }
    return findings;
  },
};
