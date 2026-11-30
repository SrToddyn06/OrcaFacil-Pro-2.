import { useEffect, useRef } from 'react';

// Pilha de "fechadores" pro botão voltar do celular.
// Componentes filhos com janelas próprias se registram aqui; o voltar fecha a de cima primeiro.
const stack: { id: number; close: () => void }[] = [];
let seq = 0;

export const runTopBackHandler = (): boolean => {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
};

// Enquanto `open` for true, o voltar chama `close` em vez de mexer na tela de trás.
export const useBackHandler = (open: boolean, close: () => void) => {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const id = ++seq;
    stack.push({ id, close: () => closeRef.current() });
    return () => {
      const i = stack.findIndex(x => x.id === id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [open]);
};
