#!/usr/bin/env node

import { program } from 'commander';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import * as colors from 'yoctocolors';
import dotenv from 'dotenv';
import { spawn } from 'child_process';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCS = fs.readFileSync(path.join(__dirname, 'yamlmusic-docs.md'), 'utf8');
const SYSTEM_PROMPT_TEMPLATE = fs.readFileSync(path.join(__dirname, 'prompts', 'system-prompt.txt'), 'utf8');

// Replace ${DOCS} placeholder with actual documentation
const SYSTEM_PROMPT = SYSTEM_PROMPT_TEMPLATE.replace('${DOCS}', DOCS);

async function generateMusic(prompt) {
  const openai = new OpenAI({
    baseURL: process.env.OPENAI_BASE_URL || 'http://localhost:11434/v1',
    apiKey: process.env.OPENAI_API_KEY || 'ollama',
  });

  const model = process.env.OPENAI_MODEL || 'deepseek-v3.1:671b-cloud';

  console.log(colors.blue('[AI]'), `Generating music configuration for: "${prompt}"`);
  console.log(colors.gray('[AI]'), `Using model: ${model}`);
  console.log();

  try {
    const completion = await openai.chat.completions.create({
      model: model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_tokens: 4000,
    });

    const response = completion.choices[0].message.content;
    
    // Extract YAML from code blocks
    const yamlMatch = response.match(/```(?:yaml|yml)?\n([\s\S]*?)\n```/);
    
    if (!yamlMatch) {
      console.error(colors.red('[ERROR]'), 'No YAML configuration found in AI response');
      console.log('\n' + colors.gray('Full response:'));
      console.log(response);
      process.exit(1);
    }

    const yaml = yamlMatch[1];
    
    // Extract explanation (everything before the code block)
    const explanation = response.substring(0, response.indexOf('```')).trim();
    
    if (explanation) {
      console.log(colors.cyan('[AI]'), 'Musical concept:');
      console.log(colors.gray(explanation));
      console.log();
    }

    return yaml;
  } catch (error) {
    console.error(colors.red('[ERROR]'), 'Failed to generate music:', error.message);
    if (error.code === 'ECONNREFUSED') {
      console.error(colors.yellow('[HINT]'), 'Make sure Ollama is running: ollama serve');
    }
    process.exit(1);
  }
}

function runMusicGenerator(yamlFile, options) {
  return new Promise((resolve, reject) => {
    const args = [path.join(process.cwd(), 'index.js'), yamlFile];
    if (options.output) {
      args.push('-o', options.output);
    }

    const child = spawn('bun', args, {
      stdio: 'inherit',
      cwd: process.cwd()
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Music generator exited with code ${code}`));
      }
    });

    child.on('error', (err) => {
      reject(err);
    });
  });
}

program
  .name('generate')
  .description('AI-powered music generation using natural language prompts')
  .argument('<prompt>', 'What kind of music to generate (e.g., "background music", "piano", "sleeping music")')
  .option('-o, --output <file>', 'Output MP3 file')
  .option('--save-yaml <file>', 'Save generated YAML to file (default: ai-generated.yaml)')
  .option('--yaml-only', 'Only generate YAML, don\'t create audio')
  .action(async (prompt, options) => {
    try {
      // Generate YAML configuration
      const yaml = await generateMusic(prompt);
      
      // Save YAML
      const yamlFile = options.saveYaml || 'ai-generated.yaml';
      fs.writeFileSync(yamlFile, yaml);
      console.log(colors.green('[SUCCESS]'), `YAML saved to ${yamlFile}`);
      console.log();

      if (options.yamlOnly) {
        console.log(colors.blue('[INFO]'), 'Skipping audio generation (--yaml-only)');
        process.exit(0);
      }

      // Generate audio
      console.log(colors.blue('[INFO]'), 'Generating audio...');
      console.log();
      
      await runMusicGenerator(yamlFile, options);
      
    } catch (error) {
      console.error(colors.red('[ERROR]'), error.message);
      console.error(error.stack);
      process.exit(1);
    }
  });

program.parse();

