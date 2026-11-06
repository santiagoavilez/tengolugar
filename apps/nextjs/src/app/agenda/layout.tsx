import { PushSync } from "./_components/push-sync";

export default function AgendaLayout(props: { children: React.ReactNode }) {
  return (
    <>
      {props.children}
      <PushSync />
    </>
  );
}
