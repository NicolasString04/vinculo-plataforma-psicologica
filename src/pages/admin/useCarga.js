import {
  useCallback,
  useEffect,
  useState,
} from "react";

// Carrega dados de uma função assíncrona e permite recarregar.
export default function useCarga(funcao) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErro("");

    try {
      setDados(await funcao());
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [funcao]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  return { dados, erro, carregando, recarregar };
}
