import { AccessBannerContainer } from "./_components/access/access-banner-container";
import { DeploymentUpdateContainer } from "./_components/deployment-update-container";
import { InstallButton } from "./_components/install/install-button";
import { InstallNoticeContainer } from "./_components/install/install-notice-container";
import { PushSync } from "./_components/push-sync";
import { AgendaTopBar } from "./_components/push/agenda-top-bar";

export default function AgendaLayout(props: { children: React.ReactNode }) {
  return (
    <>
      <AgendaTopBar />
      <AccessBannerContainer />
      <DeploymentUpdateContainer />
      {props.children}
      <PushSync />
      <InstallButton />
      <InstallNoticeContainer />
    </>
  );
}
