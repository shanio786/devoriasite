import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertContactSchema } from "@shared/schema";
import { ZodError } from "zod";
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.hostinger.com",
  port: parseInt(process.env.SMTP_PORT || "465"),
  secure: true,
  auth: {
    user: process.env.SMTP_USER || "info@devoriatech.com",
    pass: process.env.SMTP_PASS || "",
  },
});

async function sendContactEmail(data: {
  name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  service?: string | null;
  budget?: string | null;
  message: string;
}) {
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0a0f1e; color: #ffffff; padding: 30px; border-radius: 12px;">
      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="color: #06b6d4; margin: 0;">New Contact Form Submission</h1>
        <p style="color: #ffffff80; font-size: 14px;">Devoria Tech Website</p>
      </div>
      <table style="width: 100%; border-collapse: collapse;">
        <tr style="border-bottom: 1px solid #ffffff10;">
          <td style="padding: 12px; color: #06b6d4; font-weight: bold; width: 130px;">Name</td>
          <td style="padding: 12px; color: #fff;">${data.name}</td>
        </tr>
        <tr style="border-bottom: 1px solid #ffffff10;">
          <td style="padding: 12px; color: #06b6d4; font-weight: bold;">Email</td>
          <td style="padding: 12px; color: #fff;"><a href="mailto:${data.email}" style="color: #38bdf8;">${data.email}</a></td>
        </tr>
        ${data.phone ? `<tr style="border-bottom: 1px solid #ffffff10;"><td style="padding: 12px; color: #06b6d4; font-weight: bold;">Phone</td><td style="padding: 12px; color: #fff;">${data.phone}</td></tr>` : ""}
        ${data.company ? `<tr style="border-bottom: 1px solid #ffffff10;"><td style="padding: 12px; color: #06b6d4; font-weight: bold;">Company</td><td style="padding: 12px; color: #fff;">${data.company}</td></tr>` : ""}
        ${data.service ? `<tr style="border-bottom: 1px solid #ffffff10;"><td style="padding: 12px; color: #06b6d4; font-weight: bold;">Service</td><td style="padding: 12px; color: #fff;">${data.service}</td></tr>` : ""}
        ${data.budget ? `<tr style="border-bottom: 1px solid #ffffff10;"><td style="padding: 12px; color: #06b6d4; font-weight: bold;">Budget</td><td style="padding: 12px; color: #fff;">${data.budget}</td></tr>` : ""}
        <tr>
          <td style="padding: 12px; color: #06b6d4; font-weight: bold; vertical-align: top;">Message</td>
          <td style="padding: 12px; color: #fff; line-height: 1.6;">${data.message.replace(/\n/g, "<br>")}</td>
        </tr>
      </table>
      <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid #ffffff10; text-align: center;">
        <p style="color: #ffffff40; font-size: 12px;">Reply directly to this email to respond to ${data.name}</p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: `"Devoria Tech Website" <${process.env.SMTP_USER || "info@devoriatech.com"}>`,
    to: process.env.CONTACT_EMAIL || "info@devoriatech.com",
    replyTo: data.email,
    subject: `New Inquiry from ${data.name}${data.service ? ` - ${data.service}` : ""}`,
    html: htmlBody,
  });
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.post("/api/contact", async (req, res) => {
    try {
      const data = insertContactSchema.parse(req.body);
      const submission = await storage.createContactSubmission(data);

      try {
        await sendContactEmail(data);
        console.log(`Contact email sent for submission ${submission.id}`);
      } catch (emailError) {
        console.error("Failed to send contact email:", emailError);
      }

      res.json({ success: true, id: submission.id });
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ error: "Invalid form data", details: error.errors });
      } else {
        console.error("Contact form error:", error);
        res.status(500).json({ error: "Failed to submit form" });
      }
    }
  });

  return httpServer;
}
