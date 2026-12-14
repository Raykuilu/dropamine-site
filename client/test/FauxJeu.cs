// Faux WoW des essais : un programme nommé Wow.exe qui attend qu'on le ferme (5 minutes au plus). Jamais livré.
static class FauxJeu { static void Main() { System.Threading.Thread.Sleep(300000); } }
