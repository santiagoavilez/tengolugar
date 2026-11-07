import { PushSync } from "./_components/push-sync";
import { AgendaTopBar } from "./_components/push/agenda-top-bar";

export default function AgendaLayout(props: { children: React.ReactNode }) {
  return (
    <>
      <AgendaTopBar />
      {props.children}
      <PushSync />
    </>
  );
}
