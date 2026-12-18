// Keep the simulation route in the notification integration suite offline.
import mail from "nodemailer";
const local = mail.createTransport({ jsonTransport: true });
mail.createTransport = () => local;
