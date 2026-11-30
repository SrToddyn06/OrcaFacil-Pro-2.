import React, { useEffect, useRef, useState } from 'react';

// Campo numérico que não gruda zero na frente.
// O <input type="number"> controlado do React mostra "0450" quando o estado vira 0 ao apagar
// o campo e depois a pessoa digita: o React acha que "0450" == 450 e não corrige a tela.
// Aqui o texto digitado fica guardado à parte e só é trocado quando o valor muda de verdade.
type Props = React.InputHTMLAttributes<HTMLInputElement>;

const toText = (v: Props['value']) => (v === undefined || v === null ? '' : String(v));
const num = (t: string) => parseFloat(String(t).replace(',', '.'));

export const NumInput = React.forwardRef<HTMLInputElement, Props>(function NumInput(
  { value, onChange, onFocus, onBlur, ...rest },
  ref
) {
  const ext = toText(value);
  const [text, setText] = useState<string>(ext);
  const focused = useRef(false);

  useEffect(() => {
    const a = num(text);
    const b = num(ext);
    if ((isNaN(a) && isNaN(b)) || a === b) return;
    // a pessoa apagou o campo e ainda está digitando: não enfia o 0 (ou o padrão) de volta
    if (focused.current && text.trim() === '') return;
    setText(ext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ext]);

  // campo não controlado (usa defaultValue): deixa como está
  if (value === undefined) {
    return <input ref={ref} {...rest} onChange={onChange} onFocus={onFocus} onBlur={onBlur} />;
  }

  return (
    <input
      ref={ref}
      {...rest}
      value={text}
      onFocus={(e) => {
        focused.current = true;
        // valor zero: seleciona tudo, assim o que for digitado substitui o 0
        if (num(e.target.value) === 0) {
          try { e.target.select(); } catch { /* alguns teclados não deixam */ }
        }
        onFocus?.(e);
      }}
      onBlur={(e) => {
        focused.current = false;
        const a = num(text);
        const b = num(ext);
        if (!((isNaN(a) && isNaN(b)) || a === b)) setText(ext);
        onBlur?.(e);
      }}
      onChange={(e) => {
        let t = e.target.value;
        if (/^-?0\d/.test(t)) {
          t = t.replace(/^(-?)0+(?=\d)/, '$1');
          e.target.value = t;
        }
        setText(t);
        onChange?.(e);
      }}
    />
  );
});
