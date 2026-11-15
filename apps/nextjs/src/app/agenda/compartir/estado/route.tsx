import { StatusImage } from "../../_components/share/status-image";
import { shareImageResponse } from "../share-image-response";

// The 9:16 format of WhatsApp statuses and Instagram stories.
const STORY = { width: 1080, height: 1920 };

/** The signed-in barber's image for statuses and stories (PNG): name, photo and the public link. */
export const GET = () =>
  shareImageResponse(STORY, (barber) => (
    <StatusImage
      name={barber.name}
      photoUrl={barber.photoUrl}
      link={barber.link}
    />
  ));
