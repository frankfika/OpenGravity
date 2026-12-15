import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RegistrationFormBuilder, normalizeFields, validateRegistrationFields } from './RegistrationFormBuilder';
import type { RegistrationField } from './types';

function Harness() {
  const [fields, setFields] = useState<RegistrationField[]>([]);
  return <RegistrationFormBuilder mode="internal" fields={fields} registrationUrl="" registrationLabel="" saving={false} onModeChange={vi.fn()} onFieldsChange={setFields} onUrlChange={vi.fn()} onLabelChange={vi.fn()} onSave={vi.fn()} />;
}

describe('RegistrationFormBuilder', () => {
  it('adds, edits, and reorders fields without changing their identity controls', () => {
    render(<Harness />);
    expect(screen.queryByRole('option', { name: '文件' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '添加字段' }));
    fireEvent.change(screen.getByLabelText(/字段名称/), { target: { value: '姓名' } });
    fireEvent.click(screen.getByRole('button', { name: '添加字段' }));
    fireEvent.change(screen.getAllByLabelText(/字段名称/)[1], { target: { value: '项目链接' } });
    fireEvent.click(screen.getByRole('button', { name: '下移 姓名' }));
    expect(screen.getAllByLabelText<HTMLInputElement>(/字段名称/).map((input) => input.value)).toEqual(['项目链接', '姓名']);
    fireEvent.click(screen.getByRole('button', { name: '预览表单' }));
    expect(screen.getByText('项目链接')).toBeInTheDocument();
    expect(screen.getByText('姓名')).toBeInTheDocument();
  });

  it('validates labels and choice options before save', () => {
    const base = { id: 'one', label: '', type: 'text' as const, required: false };
    expect(validateRegistrationFields([{ ...base, label: '简历', type: 'file' }])).toMatch('附件上传已停用');
    expect(validateRegistrationFields([base])).toMatch('名称');
    expect(validateRegistrationFields([{ ...base, label: '方向', type: 'select', options: [] }])).toMatch('选项');
    expect(validateRegistrationFields([{ ...base, label: '方向', type: 'select', options: ['AI'] }])).toBeNull();
  });
});

it('中文输入和连续分隔符不丢选项，预览去空，重复项阻止保存', () => {
  render(<Harness />);
  fireEvent.change(screen.getByLabelText('新字段类型'), { target: { value: 'select' } });
  fireEvent.click(screen.getByRole('button', { name: '添加字段' }));
  fireEvent.change(screen.getByLabelText(/字段名称/), { target: { value: '赛道' } });
  const options = screen.getByLabelText(/选项（用中文/);
  fireEvent.change(options, { target: { value: '硬件，' } });
  expect(options).toHaveValue('硬件,');
  fireEvent.change(options, { target: { value: '硬件，软件, 硬件' } });
  expect(screen.getByRole('alert')).toHaveTextContent('重复选项');
  expect(screen.getByRole('button', { name: '保存报名设置' })).toBeDisabled();
  fireEvent.change(options, { target: { value: '硬件， 软件, ' } });
  fireEvent.click(screen.getByRole('button', { name: '预览表单' }));
  expect(screen.getByRole('option', { name: '软件' })).toBeInTheDocument();
  expect(normalizeFields([{ id: 'a', label: ' 赛道 ', type: 'select', required: true,
    options: ['硬件', ' 软件', ' '] }])[0]).toMatchObject({ label: '赛道', options: ['硬件', '软件'] });
});

it('未配置时预览与默认报名字段一致', () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: '预览表单' }));
  expect(screen.getByLabelText(/姓名/)).toHaveAttribute('maxlength', '40');
  expect(screen.getByLabelText(/联系方式/)).toHaveAttribute('maxlength', '60');
  expect(screen.getByLabelText(/想参加的原因/)).toHaveAttribute('maxlength', '200');
});
