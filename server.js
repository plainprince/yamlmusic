import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static('public'));
app.use('/creator', express.static('creator'));

// API endpoint to save YAML files
app.post('/api/save-yaml', (req, res) => {
	try {
		const { yaml, filename } = req.body;
		if (!yaml || !filename) {
			return res.status(400).json({ error: 'Missing yaml or filename' });
		}
		
		// Save to created/ folder
		const createdDir = path.join(__dirname, 'created');
		if (!fs.existsSync(createdDir)) {
			fs.mkdirSync(createdDir, { recursive: true });
		}
		
		const filePath = path.join(createdDir, filename);
		fs.writeFileSync(filePath, yaml, 'utf8');
		
		res.json({ success: true, filename });
	} catch (error) {
		console.error('Error saving YAML:', error);
		res.status(500).json({ error: 'Failed to save file' });
	}
});

// API endpoint to list saved YAML files
app.get('/api/list-yaml', (req, res) => {
	try {
		const files = fs.readdirSync(__dirname)
			.filter(f => f.endsWith('.yaml') || f.endsWith('.yml'))
			.map(f => ({
				name: f,
				path: `/creator/${f}`
			}));
		res.json(files);
	} catch (error) {
		console.error('Error listing YAML files:', error);
		res.status(500).json({ error: 'Failed to list files' });
	}
});

app.listen(port, () => {
	console.log(`Server is running on port ${port}`);
	console.log(`Player: http://localhost:${port}`);
	console.log(`Creator: http://localhost:${port}/creator/`);
});
