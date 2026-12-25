import { useEffect, useState } from "react";

// Foto do usuário; se não houver (ou falhar), mostra as iniciais.
export default function AvatarPerfil({
  foto,
  iniciais,
  className = "eh-avatar-header",
}) {
  const [erro, setErro] = useState(false);

  useEffect(() => setErro(false), [foto]);

  return (
    <span className={className}>
      {foto && !erro ? (
        <img
          src={foto}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setErro(true)}
        />
      ) : (
        iniciais
      )}
    </span>
  );
}
